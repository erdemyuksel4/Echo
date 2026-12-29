import { SCREEN_QUALITY_PRESETS, type ScreenQualityPreset } from '@echo/shared';
import { wsService } from '../websocket';
import { iceServersService } from '../iceServers';
import { ScreenAudioDuckingService } from './screenAudioDuckingService';

export interface ScreenShareTransport {
  startSharing(stream: MediaStream, channelId: string, quality: ScreenQualityPreset): Promise<void>;
  stopSharing(): Promise<void>;
  watchStream(targetUserId: string, channelId: string): Promise<MediaStream>;
  stopWatching(targetUserId: string): void;
  dropViewer(userId: string): void;
  handleSignal(fromUserId: string, channelId: string, signal: unknown): Promise<void>;
  getActiveViewerCount(): number;
  /** Called when a stream that was playing has been lost for good. */
  onStreamLost: ((publisherId: string) => void) | null;
  destroy(): void;
}

/** The viewer closed the stream before it arrived; nothing went wrong. */
export class WatchCancelled extends Error {}

const WATCH_TIMEOUT_MS = 20_000;

interface AwaitedStream {
  resolve: (stream: MediaStream) => void;
  reject: (reason: Error) => void;
}

interface WatchSignal {
  type: 'watch-request' | 'watch-offer' | 'watch-answer' | 'watch-candidate';
  sdp?: string;
  candidate?: RTCIceCandidateInit;
}

/** Whether an address was gathered by the connection whose description we have. */
function belongsTo(candidate: RTCIceCandidateInit, pc: RTCPeerConnection): boolean {
  const sdp = pc.remoteDescription?.sdp;
  if (!sdp) return false;
  const { usernameFragment } = candidate;
  return !usernameFragment || sdp.includes(`a=ice-ufrag:${usernameFragment}`);
}

export class MeshScreenShareTransport implements ScreenShareTransport {
  private localStream: MediaStream | null = null;
  private currentQuality: ScreenQualityPreset = '720p30';
  private audioDuckingService: ScreenAudioDuckingService = new ScreenAudioDuckingService();

  // Publisher side: viewerUserId -> RTCPeerConnection
  private viewerPcs: Map<string, RTCPeerConnection> = new Map();

  // Viewer side: publisherUserId -> RTCPeerConnection
  private watchingPcs: Map<string, RTCPeerConnection> = new Map();
  private remoteStreams: Map<string, MediaStream> = new Map();
  private awaitedStreams: Map<string, AwaitedStream> = new Map();
  onStreamLost: ((publisherId: string) => void) | null = null;
  private pendingCandidates: Map<string, RTCIceCandidateInit[]> = new Map();

  private get iceServers(): RTCIceServer[] {
    return iceServersService.getIceServers();
  }

  async startSharing(
    stream: MediaStream,
    channelId: string,
    quality: ScreenQualityPreset = '720p30',
  ): Promise<void> {
    try {
      await iceServersService.fetchIceServers();
    } catch (e) {
      console.warn('[ScreenShare] Failed to refresh ICE servers on startSharing:', e);
    }

    // Process audio track with smart voice chat ducking
    this.localStream = this.audioDuckingService.processStreamAudio(stream, channelId);
    this.currentQuality = quality;
  }

  async stopSharing(): Promise<void> {
    this.audioDuckingService.cleanup();

    // Close all viewer peer connections
    for (const [viewerId, pc] of this.viewerPcs.entries()) {
      pc.close();
      this.viewerPcs.delete(viewerId);
    }
    this.pendingCandidates.clear();

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
  }

  /** Whoever leaves the voice channel does not go on watching. */
  dropViewer(userId: string): void {
    this.viewerPcs.get(userId)?.close();
    this.viewerPcs.delete(userId);
  }

  getActiveViewerCount(): number {
    return this.viewerPcs.size;
  }

  async watchStream(targetUserId: string, channelId: string): Promise<MediaStream> {
    // If already watching, return existing stream
    const existing = this.remoteStreams.get(targetUserId);
    if (existing) return existing;

    this.stopWatching(targetUserId);

    try {
      await iceServersService.fetchIceServers();
    } catch (e) {
      console.warn('[ScreenShare] Failed to refresh ICE servers on watchStream:', e);
    }

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.watchingPcs.set(targetUserId, pc);

    const streamPromise = new Promise<MediaStream>((resolve, reject) => {
      const timer = setTimeout(
        () => this.failWatching(targetUserId, new Error('No stream arrived in time')),
        WATCH_TIMEOUT_MS,
      );
      this.awaitedStreams.set(targetUserId, {
        resolve: (stream) => {
          clearTimeout(timer);
          resolve(stream);
        },
        reject: (reason) => {
          clearTimeout(timer);
          reject(reason);
        },
      });
    });

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      this.remoteStreams.set(targetUserId, stream);
      this.awaitedStreams.get(targetUserId)?.resolve(stream);
      this.awaitedStreams.delete(targetUserId);
    };

    // "disconnected" often recovers by itself within seconds, "failed" never does.
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed' || this.watchingPcs.get(targetUserId) !== pc) return;
      const wasPlaying = this.remoteStreams.has(targetUserId);
      this.failWatching(targetUserId, new Error('The connection failed'));
      if (wasPlaying) this.onStreamLost?.(targetUserId);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        wsService.sendShareSignal(channelId, targetUserId, {
          type: 'watch-candidate',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    // Tell the publisher we want to watch their stream
    wsService.sendShareSignal(channelId, targetUserId, {
      type: 'watch-request',
    });

    return streamPromise;
  }

  stopWatching(targetUserId: string): void {
    this.failWatching(targetUserId, new WatchCancelled());
  }

  private failWatching(targetUserId: string, reason: Error): void {
    const pc = this.watchingPcs.get(targetUserId);
    if (pc) {
      pc.close();
      this.watchingPcs.delete(targetUserId);
    }
    this.remoteStreams.delete(targetUserId);
    this.awaitedStreams.get(targetUserId)?.reject(reason);
    this.awaitedStreams.delete(targetUserId);
    this.pendingCandidates.delete(targetUserId);
  }

  async handleSignal(fromUserId: string, channelId: string, rawSignal: unknown): Promise<void> {
    const signal = rawSignal as WatchSignal;
    if (!signal || !signal.type) return;

    switch (signal.type) {
      case 'watch-request': {
        // We are the publisher; a viewer wants our stream
        await this.handleWatchRequestFromViewer(fromUserId, channelId);
        break;
      }
      case 'watch-offer': {
        // Viewer received offer from publisher
        if (signal.sdp) await this.handleOfferFromPublisher(fromUserId, channelId, signal.sdp);
        break;
      }
      case 'watch-answer': {
        // Publisher received answer from viewer
        const pc = this.viewerPcs.get(fromUserId);
        if (pc && signal.sdp) {
          await pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'answer', sdp: signal.sdp }),
          );
          await this.drainPendingCandidates(fromUserId, pc);
        }
        break;
      }
      case 'watch-candidate': {
        // ICE candidate from either side
        if (signal.candidate) {
          const pc = this.connectionFor(fromUserId, signal.candidate);
          if (pc) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } catch (err) {
              console.warn('[ScreenShare] Failed to add ICE candidate:', err);
            }
          } else {
            const list = this.pendingCandidates.get(fromUserId) ?? [];
            list.push(signal.candidate);
            this.pendingCandidates.set(fromUserId, list);
          }
        }
        break;
      }
      default:
        break;
    }
  }

  /** Two people can watch each other, so an address may belong to either of two connections. */
  private connectionFor(
    userId: string,
    candidate: RTCIceCandidateInit,
  ): RTCPeerConnection | undefined {
    return [this.viewerPcs.get(userId), this.watchingPcs.get(userId)].find(
      (pc) => pc !== undefined && belongsTo(candidate, pc),
    );
  }

  private async handleWatchRequestFromViewer(
    viewerUserId: string,
    channelId: string,
  ): Promise<void> {
    if (!this.localStream) {
      console.warn('Watch request received but no local screen stream available');
      return;
    }

    // Clean up any existing pc for this viewer
    const existingPc = this.viewerPcs.get(viewerUserId);
    if (existingPc) existingPc.close();

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.viewerPcs.set(viewerUserId, pc);

    // Add local stream tracks to PC
    const config = SCREEN_QUALITY_PRESETS[this.currentQuality];
    for (const track of this.localStream.getTracks()) {
      const sender = pc.addTrack(track, this.localStream);
      if (track.kind === 'video' && sender) {
        void this.applyBitrateLimits(sender, config.maxBitrate, config.frameRate);
      }
    }

    this.preferHardwareCodec(pc, 'video/H264');

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        wsService.sendShareSignal(channelId, viewerUserId, {
          type: 'watch-candidate',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed') return;
      pc.close();
      if (this.viewerPcs.get(viewerUserId) === pc) this.viewerPcs.delete(viewerUserId);
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      wsService.sendShareSignal(channelId, viewerUserId, {
        type: 'watch-offer',
        sdp: pc.localDescription?.sdp,
      });
    } catch (err) {
      console.error('Failed to create screen share offer for viewer:', err);
    }
  }

  private async handleOfferFromPublisher(
    publisherUserId: string,
    channelId: string,
    sdp: string,
  ): Promise<void> {
    // Only a stream we asked for
    const pc = this.watchingPcs.get(publisherUserId);
    if (!pc) return;

    try {
      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }));
      await this.drainPendingCandidates(publisherUserId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      wsService.sendShareSignal(channelId, publisherUserId, {
        type: 'watch-answer',
        sdp: pc.localDescription?.sdp,
      });
    } catch (err) {
      console.error('Failed to handle screen share offer from publisher:', err);
    }
  }

  private async drainPendingCandidates(userId: string, pc: RTCPeerConnection): Promise<void> {
    const waiting = this.pendingCandidates.get(userId) ?? [];
    const isForOther = (c: RTCIceCandidateInit): boolean => !belongsTo(c, pc);
    const pending = waiting.filter((c) => !isForOther(c));
    for (const cand of pending) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (err) {
        console.warn(`[ScreenShare] Failed to drain pending ICE candidate for ${userId}:`, err);
      }
    }
    this.pendingCandidates.set(userId, waiting.filter(isForOther));
  }

  private preferHardwareCodec(pc: RTCPeerConnection, mimeType = 'video/H264'): void {
    try {
      const transceivers = pc.getTransceivers();
      for (const transceiver of transceivers) {
        if (
          transceiver.receiver.track.kind === 'video' ||
          transceiver.sender.track?.kind === 'video'
        ) {
          const capabilities = RTCRtpReceiver.getCapabilities('video');
          if (capabilities?.codecs) {
            const preferred = capabilities.codecs.filter(
              (c) => c.mimeType.toLowerCase() === mimeType.toLowerCase(),
            );
            const rest = capabilities.codecs.filter(
              (c) => c.mimeType.toLowerCase() !== mimeType.toLowerCase(),
            );
            transceiver.setCodecPreferences([...preferred, ...rest]);
          }
        }
      }
    } catch (err) {
      console.warn('Failed to set codec preference:', err);
    }
  }

  private async applyBitrateLimits(
    sender: RTCRtpSender,
    maxBitrate: number,
    maxFramerate: number,
  ): Promise<void> {
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0]!.maxBitrate = maxBitrate;
      params.encodings[0]!.maxFramerate = maxFramerate;
      await sender.setParameters(params);
    } catch (err) {
      console.warn('Failed to apply screen share bitrate limits:', err);
    }
  }

  destroy(): void {
    void this.stopSharing();
    for (const [id, pc] of this.watchingPcs.entries()) {
      pc.close();
      this.watchingPcs.delete(id);
    }
    this.remoteStreams.clear();
    this.awaitedStreams.clear();
  }
}

export const screenShareTransport: ScreenShareTransport = new MeshScreenShareTransport();
