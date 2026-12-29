import {
  type VoiceSignalData,
  type PeerDiagnosticsStats,
  type VoiceParticipant,
  UserAudioState,
} from '@echo/shared';
import { setMicLevel } from '../stores/useMicLevelStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { wsService } from './websocket';
import { checkMay } from './permissions';
import { soundService } from './sound';
import { iceServersService } from './iceServers';
import { VoiceClip } from './voiceClip';
import { useSoundLevelStore } from '../stores/useSoundLevelStore';
import {
  getPeerSoundLevel,
  setPeerSoundLevel,
  type PeerSoundKind,
} from '../stores/usePeerSoundStore';
import { encodeSound, PeerSounds } from './peerSounds';
import { getVoiceSound, stopLocally } from './voiceSounds';
import {
  createRNNoiseProcessor,
  type RNNoiseProcessorInstance,
  getRnnoise,
} from './rnnoise/rnnoiseProcessor';

interface PreviousPeerStats {
  bytesReceived: number;
  timestamp: number;
}

export type NoiseSuppressionMode = 'ai' | 'standard' | 'off';

export interface AudioProcessingSettings {
  noiseSuppressionMode: NoiseSuppressionMode;
  echoCancellation: boolean;
  autoGainControl: boolean;
}

const DEFAULT_AUDIO_PROCESSING_SETTINGS: AudioProcessingSettings = {
  noiseSuppressionMode: 'ai',
  echoCancellation: true,
  autoGainControl: true,
};

// A peer that is not connected after this long is rebuilt. Both sides may notice the failure,
// so one of them waits longer and only acts if the other did not.
const PEER_CONNECT_TIMEOUT_MS = 15_000;
const PEER_RETRY_DELAY_MS = 1_000;
const PEER_BACKUP_EXTRA_MS = 5_000;

// Doubling the amplitude is barely noticeable for someone with a quiet microphone, so the
// upper half of the 0-200% slider goes further: 200% is eight times the amplitude (+18 dB).
const MAX_PEER_BOOST = 8;

function peerVolumeToGain(volume: number): number {
  return volume <= 1 ? volume : 1 + (volume - 1) * (MAX_PEER_BOOST - 1);
}

interface PeerLimiter {
  compressor: DynamicsCompressorNode;
  makeupCompensation: GainNode;
}

const peerLimiters = new WeakMap<GainNode, PeerLimiter>();

/** Plays a peer through a limiter, so that boosted voices do not clip. */
function connectPeerOutput(gainNode: GainNode, context: AudioContext): void {
  const compressor = new DynamicsCompressorNode(context, { knee: 0, attack: 0, release: 0.1 });
  const makeupCompensation = new GainNode(context);
  gainNode.connect(compressor).connect(makeupCompensation).connect(context.destination);
  peerLimiters.set(gainNode, { compressor, makeupCompensation });
}

/** Limits only boosted voices; up to 100% the signal passes through unchanged. */
function setPeerLimiting(gainNode: GainNode, enabled: boolean, now: number): void {
  const limiter = peerLimiters.get(gainNode);
  if (!limiter) return;
  limiter.compressor.threshold.setValueAtTime(enabled ? -8 : 0, now);
  limiter.compressor.ratio.setValueAtTime(enabled ? 20 : 1, now);
  // The compressor always adds make-up gain, (1 / gain at full scale) ^ 0.6 = 4.56 dB with
  // these settings. Undo it to leave room for peaks.
  limiter.makeupCompensation.gain.setValueAtTime(enabled ? 10 ** (-4.56 / 20) : 1, now);
}

/** The DTLS fingerprint identifies the RTCPeerConnection that produced an SDP. */
function sdpFingerprint(sdp: string): string | undefined {
  return /^a=fingerprint:(.+)$/m.exec(sdp)?.[1]?.trim();
}

/** How long our join sound waits for the slowest connection. */
const JOIN_SOUND_WAIT_MS = 5000;
const SOUND_CHANNEL_WAIT_MS = 1000;

class WebRTCVoiceService {
  private localStream: MediaStream | null = null;
  private rawLocalStream: MediaStream | null = null;
  private rnnoiseProcessorInstance: RNNoiseProcessorInstance | null = null;
  private rawTestMicStream: MediaStream | null = null;
  private testMicRnnoiseInstance: RNNoiseProcessorInstance | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private vadInterval: ReturnType<typeof setInterval> | null = null;
  private diagnosticsInterval: ReturnType<typeof setInterval> | null = null;

  private peers: Map<string, RTCPeerConnection> = new Map();
  private peerAudioElements: Map<string, HTMLAudioElement> = new Map();
  private peerGainNodes: Map<string, GainNode> = new Map();
  /** Connections to older versions while a sound is mixed into our voice for them. */
  private mixed: RTCPeerConnection[] = [];
  private readonly peerSounds = new Map<string, PeerSounds>();
  /** Where the sounds of a person are heard, apart from their voice. */
  private readonly peerSoundGains = new Map<string, GainNode>();
  private peerAudioContext: AudioContext | null = null;
  private peerDisplayNames: Map<string, string> = new Map();
  private pendingCandidates: Map<string, RTCIceCandidateInit[]> = new Map();
  private prevStats: Map<string, PreviousPeerStats> = new Map();
  private peerRecoveryTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  /** Whose client plays the music we are connected to. */
  private botHostId: string | null = null;
  /** Changes on every join and leave, so an unfinished join can tell it was superseded. */
  private isPushMuted = false;
  private joinAttempt = 0;
  /** The server has put us in the channel and told us who else is there. */
  private isJoinConfirmed = false;
  /** The others can be heard, or there are none; until then nobody is shown that we joined. */
  private hasConnected = false;
  /** Carries our own join sound while it plays, instead of the plain microphone. */
  private clip: VoiceClip | null = null;
  private isEffect = false;
  /** Connections kept open only until our own leave sound has been sent. */
  private farewell: { channelId: string; end: () => void } | null = null;
  private isReacquiringMic = false;
  private isTestMicLoopback = false;

  private iceServers: RTCIceServer[] = iceServersService.getIceServers();

  private currentGroupId: string | null = null;
  private currentChannelId: string | null = null;
  private lastSpeakingState = false;
  private speakingSilenceTimer: ReturnType<typeof setTimeout> | null = null;

  private audioProcessing: AudioProcessingSettings = (() => {
    try {
      const saved = localStorage.getItem('echo_audio_processing');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AudioProcessingSettings> & {
          rnnoise?: boolean;
          noiseSuppression?: boolean;
        };
        let noiseSuppressionMode: NoiseSuppressionMode =
          DEFAULT_AUDIO_PROCESSING_SETTINGS.noiseSuppressionMode;
        if (
          parsed.noiseSuppressionMode === 'ai' ||
          parsed.noiseSuppressionMode === 'standard' ||
          parsed.noiseSuppressionMode === 'off'
        ) {
          noiseSuppressionMode = parsed.noiseSuppressionMode;
        } else if (typeof parsed.rnnoise === 'boolean') {
          noiseSuppressionMode = parsed.rnnoise
            ? 'ai'
            : parsed.noiseSuppression
              ? 'standard'
              : 'off';
        }
        return {
          noiseSuppressionMode,
          echoCancellation:
            typeof parsed.echoCancellation === 'boolean'
              ? parsed.echoCancellation
              : DEFAULT_AUDIO_PROCESSING_SETTINGS.echoCancellation,
          autoGainControl:
            typeof parsed.autoGainControl === 'boolean'
              ? parsed.autoGainControl
              : DEFAULT_AUDIO_PROCESSING_SETTINGS.autoGainControl,
        };
      }
    } catch {
      // Ignore
    }
    return { ...DEFAULT_AUDIO_PROCESSING_SETTINGS };
  })();

  private selectedInputDeviceId: string | null = (() => {
    try {
      return localStorage.getItem('echo_voice_input_device') || null;
    } catch {
      return null;
    }
  })();
  private selectedOutputDeviceId: string | null = (() => {
    try {
      return localStorage.getItem('echo_voice_output_device') || null;
    } catch {
      return null;
    }
  })();
  private selectedVideoDeviceId: string | null = null;
  private localCameraStream: MediaStream | null = null;
  private outputVolume = 1.0;
  private testMicStream: MediaStream | null = null;
  private testMicAudioEl: HTMLAudioElement | null = null;

  async init(): Promise<void> {
    await iceServersService.fetchIceServers();
    this.iceServers = iceServersService.getIceServers();

    // Pre-load RNNoise AI neural network WASM in the background
    void getRnnoise().catch((err: unknown) => {
      console.warn('[Echo WebRTC] RNNoise preloading warning:', err);
    });

    if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
      navigator.mediaDevices.ondevicechange = () => {
        console.log('[Echo WebRTC] Audio/Video device change detected.');
        if (this.currentChannelId) {
          // The processed track in localStream never ends, only the hardware track does
          const liveMicTracks = this.rawLocalStream
            ?.getAudioTracks()
            .filter((t) => t.readyState === 'live');
          if (!liveMicTracks || liveMicTracks.length === 0) {
            void this.reacquireLocalAudio();
          }
        }
      };
    }
  }

  async join(
    groupId: string,
    groupName: string,
    channelId: string,
    channelName: string,
  ): Promise<void> {
    const voiceStore = useVoiceStore.getState();
    if (!checkMay(groupId, 'joinVoice', 'Bu grupta sese katılma yetkin yok.')) return;

    // If already in a channel, leave first
    if (this.currentChannelId) {
      this.leave();
    }

    // Our leave message has to reach the server before the new join.
    this.farewell?.end();

    const attempt = ++this.joinAttempt;
    this.isJoinConfirmed = false;
    this.hasConnected = false;
    this.currentGroupId = groupId;
    this.currentChannelId = channelId;
    voiceStore.setConnecting(groupId, groupName, channelId, channelName);

    // Refresh ICE / TURN relay credentials
    try {
      await iceServersService.fetchIceServers();
      this.iceServers = iceServersService.getIceServers();
    } catch (e) {
      console.warn('[Echo WebRTC] Failed to refresh ICE servers on join:', e);
    }
    if (attempt !== this.joinAttempt) return;

    try {
      // 1. Get microphone stream with configured Audio Processing
      const audioConstraints = this.getAudioConstraints();

      let rawStream: MediaStream;
      try {
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
      } catch (deviceErr) {
        console.warn('[Echo WebRTC] Selected input device failed, falling back:', deviceErr);
        this.selectedInputDeviceId = null;
        try {
          rawStream = await navigator.mediaDevices.getUserMedia({
            audio: this.getAudioConstraints(null),
            video: false,
          });
        } catch {
          console.warn(
            '[Echo WebRTC] Fallback with constraints failed, requesting raw audio: true',
          );
          rawStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
        }
      }

      // The user left (or switched channels) while the microphone was opening
      if (attempt !== this.joinAttempt) {
        rawStream.getTracks().forEach((t) => t.stop());
        return;
      }

      const micTrack = await this.attachRNNoiseToLocalStream(rawStream);
      this.localStream = new MediaStream([micTrack]);

      // Apply current mute / PTT state
      this.updateAudioTrackState();

      // 2. Setup VAD (Voice Activity Detection)
      this.setupVAD(this.localStream);

      // 3. Inform server via WS
      wsService.joinVoice(groupId, channelId, getVoiceSound('join') !== null);
      void this.sendJoinSound(attempt);

      // 4. Start diagnostics polling
      this.startDiagnostics();

      // Connection safety gate: only mark connected if alone or once peer connection is up
      this.updateConnectionStatusGate();
    } catch (err) {
      if (attempt !== this.joinAttempt) return;
      console.error('Failed to get user media or join voice channel:', err);
      this.leave();
    }
  }

  leave(): void {
    this.joinAttempt++;
    const voiceStore = useVoiceStore.getState();
    const myUserId = useAuthStore.getState().identity?.userId;

    const exitingChannelId = this.currentChannelId;
    const exitingGroupId = this.currentGroupId;

    // However we leave, the screen must not go on being captured.
    const share = useScreenShareStore.getState();
    if (exitingChannelId && share.isSharing) void share.stopSharing(exitingChannelId);
    // A stream carries what its computer plays, so our own leave sound would come back to us.
    if (exitingChannelId && share.viewingShare?.channelId === exitingChannelId) {
      share.stopWatching();
    }
    // Our own join sound or effect ends here too.
    if (exitingChannelId) stopLocally();

    // Immediately null out channel ID so no incoming tracks/signals can be processed or played
    this.currentChannelId = null;
    this.currentGroupId = null;
    this.isPushMuted = false;

    if (exitingChannelId) {
      // Only the others hear it; we have left.
      const ownSound = getVoiceSound('leave');
      if (myUserId) {
        voiceStore.removeChannelParticipant(exitingChannelId, myUserId);
      }
      if (!ownSound || !this.startFarewell(ownSound, exitingChannelId, exitingGroupId)) {
        wsService.leaveVoice(exitingChannelId, exitingGroupId ?? undefined);
      }
    }
    this.dropClip();

    // Stop VAD
    if (this.vadInterval) {
      clearInterval(this.vadInterval);
      this.vadInterval = null;
    }
    if (this.speakingSilenceTimer) {
      clearTimeout(this.speakingSilenceTimer);
      this.speakingSilenceTimer = null;
    }
    if (this.audioContext) {
      try {
        void this.audioContext.close();
      } catch {
        // Ignore
      }
      this.audioContext = null;
      this.analyser = null;
    }

    // Stop diagnostics
    if (this.diagnosticsInterval) {
      clearInterval(this.diagnosticsInterval);
      this.diagnosticsInterval = null;
    }

    // Stop local stream tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      this.localStream = null;
    }

    // Stop and clean up RNNoise AI processor
    if (this.rnnoiseProcessorInstance) {
      this.rnnoiseProcessorInstance.destroy();
      this.rnnoiseProcessorInstance = null;
    }
    if (this.rawLocalStream) {
      this.rawLocalStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      this.rawLocalStream = null;
    }

    // Stop local camera stream tracks
    if (this.localCameraStream) {
      this.localCameraStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      this.localCameraStream = null;
    }

    this.peerRecoveryTimers.forEach((timer) => clearTimeout(timer));
    this.peerRecoveryTimers.clear();

    // Close all peer connections and detach handlers
    for (const [peerId, pc] of this.peers.entries()) {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch (err) {
        console.warn(`Error closing peer ${peerId}:`, err);
      }
    }
    this.peers.clear();

    // Pause, stop all tracks, and remove all peer audio elements
    for (const audio of this.peerAudioElements.values()) {
      try {
        audio.pause();
        if (audio.srcObject instanceof MediaStream) {
          audio.srcObject.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {
              // Ignore
            }
          });
        }
        audio.srcObject = null;
        audio.remove();
      } catch (err) {
        console.warn('Error cleaning up audio element:', err);
      }
    }
    this.peerAudioElements.clear();

    // DOM Sweep: Clean up ANY orphaned audio elements in DOM
    if (typeof document !== 'undefined') {
      document.querySelectorAll<HTMLAudioElement>('audio[data-echo-peer]').forEach((el) => {
        try {
          el.pause();
          if (el.srcObject instanceof MediaStream) {
            el.srcObject.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch {
                // Ignore
              }
            });
          }
          el.srcObject = null;
          el.remove();
        } catch {
          // Ignore
        }
      });
    }

    this.peerGainNodes.forEach((gain) => {
      try {
        gain.disconnect();
      } catch {
        // Ignore
      }
    });
    this.peerGainNodes.clear();
    this.peerSounds.forEach((sounds) => sounds.close());
    this.peerSounds.clear();
    this.peerSoundGains.clear();

    if (this.peerAudioContext) {
      try {
        void this.peerAudioContext.close();
      } catch {
        // Ignore
      }
      this.peerAudioContext = null;
    }

    this.peerDisplayNames.clear();
    this.pendingCandidates.clear();
    this.prevStats.clear();
    this.lastSpeakingState = false;

    useVoiceStore.getState().setDisconnected();
  }

  isLeavingChannel(channelId: string): boolean {
    return this.farewell?.channelId === channelId;
  }

  private sendAudioTrack(peers: Iterable<RTCPeerConnection>, track: MediaStreamTrack | null): void {
    for (const pc of peers) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
      sender?.replaceTrack(track).catch((err: unknown) => {
        console.warn('[Echo WebRTC] Audio track could not be replaced:', err);
      });
    }
  }

  private clipState(): { playingSound: boolean; playingEffect: boolean } {
    return { playingSound: this.clip !== null, playingEffect: this.clip !== null && this.isEffect };
  }

  /** The microphone changes, so what was mixed with the old one ends. */
  private dropClip(): void {
    if (this.clip) this.peerSounds.forEach((sounds) => sounds.stopSending());
    this.clip?.close();
    this.clip = null;
    this.mixed = [];
  }

  /** Sends our own join sound once everybody in the channel can hear us. */
  private async sendJoinSound(attempt: number): Promise<void> {
    const samples = getVoiceSound('join');
    if (!samples) return;
    const deadline = Date.now() + JOIN_SOUND_WAIT_MS;
    const people = (): RTCPeerConnection[] =>
      [...this.peers].filter(([id]) => !id.startsWith('bot-')).map(([, pc]) => pc);
    const isReady = (): boolean =>
      this.isJoinConfirmed && people().every((pc) => pc.connectionState === 'connected');
    while (attempt === this.joinAttempt && !isReady() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // The way for sounds opens just after the voice. With an older version it never does.
    const openBy = Date.now() + SOUND_CHANNEL_WAIT_MS;
    const isWaiting = (): boolean => [...this.peerSounds.values()].some((s) => !s.isOpen);
    while (attempt === this.joinAttempt && isWaiting() && Date.now() < openBy) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (attempt !== this.joinAttempt || !this.localStream) return;
    if (!people().some((pc) => pc.connectionState === 'connected')) return;
    await this.sendClip(samples, false);
  }

  /** Sends one of our sound effects to the channel; settles when it is over. */
  async playEffect(samples: Float32Array<ArrayBuffer>): Promise<void> {
    if (this.localStream && this.isJoinConfirmed) await this.sendClip(samples, true);
  }

  stopEffect(): void {
    if (this.clip) this.peerSounds.forEach((sounds) => sounds.stopSending());
    this.clip?.close();
  }

  /**
   * Sends a sound to everybody. A new one takes the place of the one before. Only for versions
   * before 0.1.86 it is mixed into our voice.
   */
  private async sendClip(samples: Float32Array<ArrayBuffer>, isEffect: boolean): Promise<void> {
    const people = [...this.peers].filter(([id]) => !id.startsWith('bot-'));
    const mixed = this.sendSounds(people, samples, isEffect ? 'effects' : 'personal');
    this.mixed = mixed;
    const previous = this.clip;
    const clip = new VoiceClip(samples, this.localStream?.getAudioTracks()[0] ?? null);
    this.clip = clip;
    this.isEffect = isEffect;
    this.sendAudioTrack(mixed, clip.track);
    previous?.close();
    this.sendOwnState();
    clip.start();
    await clip.finished;
    if (this.clip !== clip) return;
    this.clip = null;
    this.mixed = [];
    this.sendAudioTrack(mixed, this.localStream?.getAudioTracks()[0] ?? null);
    this.sendOwnState();
    clip.close();
  }

  /** Returns the connections to older versions, which cannot take a sound of its own. */
  private sendSounds(
    people: [string, RTCPeerConnection][],
    samples: Float32Array<ArrayBuffer>,
    kind: PeerSoundKind,
  ): RTCPeerConnection[] {
    const canReceive = (id: string): boolean => this.peerSounds.get(id)?.isOpen ?? false;
    const receivers = people.filter(([id]) => canReceive(id));
    if (receivers.length > 0) {
      const sound = encodeSound(samples);
      for (const [id] of receivers) {
        this.peerSounds
          .get(id)
          ?.send(sound, kind)
          .catch((err: unknown) => console.warn('A sound could not be sent:', err));
      }
    }
    return people.filter(([id]) => !canReceive(id)).map(([, pc]) => pc);
  }

  /** Where the sounds of a person are heard, with a loudness of their own. */
  private soundOutput(peerId: string): AudioNode | null {
    const context = this.peerAudioContext;
    if (!context || context.state === 'closed') return null;
    let gain = this.peerSoundGains.get(peerId);
    if (!gain) {
      gain = new GainNode(context);
      connectPeerOutput(gain, context);
      this.peerSoundGains.set(peerId, gain);
    }
    return gain;
  }

  /**
   * Keeps the connections for the length of our leave sound. They carry nothing but that sound:
   * the microphone and camera are cut at once. Returns false when there is nobody to hear it.
   */
  private startFarewell(
    samples: Float32Array<ArrayBuffer>,
    channelId: string,
    groupId: string | null,
  ): boolean {
    const listeners = [...this.peers].filter(
      ([id, pc]) => !id.startsWith('bot-') && pc.connectionState === 'connected',
    );
    if (listeners.length === 0) return false;

    const clip = new VoiceClip(samples, null);
    const mixed = this.sendSounds(listeners, samples, 'personal');
    for (const [id, pc] of listeners) {
      this.peers.delete(id);
      this.peerSounds.delete(id);
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      const camera = pc.getSenders().find((s) => s.track?.kind === 'video');
      void camera?.replaceTrack(null);
    }
    const connections = listeners.map(([, pc]) => pc);
    this.sendAudioTrack(mixed, clip.track);
    this.sendAudioTrack(
      connections.filter((pc) => !mixed.includes(pc)),
      null,
    );
    wsService.sendVoiceState(
      channelId,
      { muted: true, deafened: false, speaking: false, camera: false, playingSound: true },
      groupId ?? undefined,
    );
    clip.start();

    const farewell = {
      channelId,
      end: (): void => {
        if (this.farewell !== farewell) return;
        this.farewell = null;
        clip.close();
        connections.forEach((pc) => pc.close());
        wsService.leaveVoice(channelId, groupId ?? undefined, true);
      },
    };
    this.farewell = farewell;
    void clip.finished.then(farewell.end);
    return true;
  }

  private sendOwnState(): void {
    if (!this.currentChannelId) return;
    const { isMuted, isDeafened, isSpeaking } = useVoiceStore.getState();
    wsService.sendVoiceState(this.currentChannelId, {
      muted: isMuted,
      deafened: isDeafened,
      speaking: isSpeaking,
      ...this.clipState(),
    });
  }

  /** The server did not let us into the channel, for example because it is full. */
  joinRefused(): void {
    if (this.currentChannelId && !this.isJoinConfirmed) this.leave();
  }

  isStillConnecting(): boolean {
    return this.currentChannelId !== null && !this.hasConnected;
  }

  isInChannel(): boolean {
    return this.currentChannelId !== null && this.localStream !== null;
  }

  // Called when someone (including self) joins or existing participants are provided
  handleUserJoined(
    channelId: string,
    joinedUserId: string,
    joinedDisplayName: string,
    existingParticipants: VoiceParticipant[],
  ): void {
    if (channelId !== this.currentChannelId) return;

    const myUserId = useAuthStore.getState().identity?.userId;

    if (joinedUserId === myUserId) {
      // WE just joined: We are the polite peer. Initiate WebRTC offers to ALL existing participants!
      for (const peer of existingParticipants) {
        if (peer.userId !== myUserId) {
          // The music state that follows tells who speaks for the bot; see syncBotPeerState.
          if (peer.userId.startsWith('bot-')) continue;
          // Others dropped their side when our signaling connection was lost, so a leftover
          // connection from before the reconnect is unusable: always start fresh.
          this.closePeer(peer.userId);
          void this.initiateOffer(peer.userId, peer.displayName);
        }
      }
    } else {
      // Someone else joined: Register their display name and wait for their offer
      this.peerDisplayNames.set(joinedUserId, joinedDisplayName);
    }
    if (joinedUserId === myUserId) this.isJoinConfirmed = true;
    this.updateConnectionStatusGate();
  }

  /** Connects to the bot through the client that plays the music, and again when that changes. */
  syncBotPeerState(channelId: string, hostUserId: string | undefined, botId = 'bot-music'): void {
    if (channelId !== this.currentChannelId) return;
    const myUserId = useAuthStore.getState().identity?.userId;
    const participants = useVoiceStore.getState().channelParticipants[channelId] ?? [];
    const bot = participants.find((p) => p.userId === botId);

    if (!bot || !hostUserId || hostUserId === myUserId) {
      this.closePeer(botId);
      this.botHostId = hostUserId ?? null;
      return;
    }
    if (this.botHostId !== hostUserId) this.closePeer(botId);
    this.botHostId = hostUserId;
    if (!this.peers.has(botId)) void this.initiateOffer(botId, bot.displayName);
  }

  handleUserLeft(channelId: string, leftUserId: string): void {
    if (channelId !== this.currentChannelId) return;

    this.closePeer(leftUserId);
    this.peerDisplayNames.delete(leftUserId);

    // Remove from diagnostics
    const currentDiag = { ...useVoiceStore.getState().diagnostics };
    delete currentDiag[leftUserId];
    useVoiceStore.getState().setDiagnostics(currentDiag);

    this.updateConnectionStatusGate();
  }

  /** Closes one peer connection and everything that plays its media. */
  private closePeer(peerId: string): void {
    this.clearPeerRecovery(peerId);

    const pc = this.peers.get(peerId);
    if (pc) {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignore
      }
      this.peers.delete(peerId);
    }

    const audio = this.peerAudioElements.get(peerId);
    if (audio) {
      try {
        audio.pause();
        if (audio.srcObject instanceof MediaStream) {
          audio.srcObject.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {
              // Ignore
            }
          });
        }
        audio.srcObject = null;
        audio.remove();
      } catch {
        // Ignore
      }
      this.peerAudioElements.delete(peerId);
    }

    this.peerSounds.get(peerId)?.close();
    this.peerSounds.delete(peerId);
    // Not disconnected: a leave sound may still be playing.
    this.peerSoundGains.delete(peerId);

    const gainNode = this.peerGainNodes.get(peerId);
    if (gainNode) {
      try {
        gainNode.disconnect();
      } catch {
        // Ignore
      }
      this.peerGainNodes.delete(peerId);
    }

    this.pendingCandidates.delete(peerId);
    this.prevStats.delete(peerId);
    useVoiceStore.getState().removePeerCameraStream(peerId);
  }

  private clearPeerRecovery(peerId: string): void {
    const timer = this.peerRecoveryTimers.get(peerId);
    if (timer) {
      clearTimeout(timer);
      this.peerRecoveryTimers.delete(peerId);
    }
  }

  /** The user with the smaller id leads: it retries first and its offer wins a collision. */
  private isLeadingPeer(peerId: string): boolean {
    return (useAuthStore.getState().identity?.userId ?? '') < peerId;
  }

  /** Replaces the connection with a new one unless it gets connected within the delay. */
  private schedulePeerRecovery(peerId: string, pc: RTCPeerConnection, delayMs: number): void {
    this.clearPeerRecovery(peerId);
    const delay = delayMs + (this.isLeadingPeer(peerId) ? 0 : PEER_BACKUP_EXTRA_MS);
    this.peerRecoveryTimers.set(
      peerId,
      setTimeout(() => {
        this.peerRecoveryTimers.delete(peerId);
        if (this.peers.get(peerId) !== pc || pc.connectionState === 'connected') return;
        console.warn(`[Echo WebRTC] Peer ${peerId} is not connected, rebuilding the connection.`);
        const displayName = this.peerDisplayNames.get(peerId) || 'Kullanıcı';
        this.closePeer(peerId);
        void this.initiateOffer(peerId, displayName);
      }, delay),
    );
  }

  async handleSignal(
    fromUserId: string,
    signal: VoiceSignalData,
    channelId?: string,
  ): Promise<void> {
    if (!this.currentChannelId) return;
    if (channelId && channelId !== this.currentChannelId) return;
    // Whoever is connected hears our microphone, so only people in the channel may connect.
    const participants = useVoiceStore.getState().channelParticipants[this.currentChannelId] ?? [];
    if (!participants.some((p) => p.userId === fromUserId)) return;

    if (signal.type === 'offer') {
      await this.handleOffer(fromUserId, signal.sdp);
    } else if (signal.type === 'answer') {
      await this.handleAnswer(fromUserId, signal.sdp);
    } else if (signal.type === 'candidate') {
      await this.handleCandidate(fromUserId, signal);
    }
  }

  private syncTracks(pc: RTCPeerConnection, peerId: string): void {
    // The bot only sends; our microphone and camera are none of its business.
    if (peerId.startsWith('bot-')) return;
    if (this.localStream) {
      const microphone = this.localStream.getAudioTracks()[0];
      const audioTrack = this.mixed.includes(pc) ? this.clip?.track : microphone;
      if (audioTrack) {
        const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
        if (!audioSender) {
          try {
            pc.addTrack(audioTrack, this.localStream);
          } catch (e) {
            console.warn('[Echo WebRTC] Failed to add audio track to pc:', e);
          }
        } else if (audioSender.track !== audioTrack) {
          void audioSender.replaceTrack(audioTrack);
        }
      }
    }

    if (this.localCameraStream) {
      const videoTrack = this.localCameraStream.getVideoTracks()[0];
      if (videoTrack) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (!videoSender) {
          try {
            pc.addTrack(videoTrack, this.localCameraStream);
          } catch (e) {
            console.warn('[Echo WebRTC] Failed to add video track to pc:', e);
          }
        } else if (videoSender.track !== videoTrack) {
          void videoSender.replaceTrack(videoTrack);
        }
      }
    }
  }

  private async initiateOffer(peerId: string, displayName: string): Promise<void> {
    if (!this.currentChannelId) return;
    this.peerDisplayNames.set(peerId, displayName);

    let pc: RTCPeerConnection;
    try {
      pc = this.getOrCreatePeerConnection(peerId, displayName);
    } catch {
      return;
    }

    // Ensure local audio and video tracks are attached before offer
    this.syncTracks(pc, peerId);

    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });

      if (!this.currentChannelId) {
        try {
          pc.close();
        } catch {
          // Ignore
        }
        return;
      }

      await pc.setLocalDescription(offer);

      if (!this.currentChannelId) {
        try {
          pc.close();
        } catch {
          // Ignore
        }
        return;
      }

      if (this.currentChannelId && pc.localDescription) {
        wsService.sendVoiceSignal(this.currentChannelId, peerId, {
          type: 'offer',
          sdp: pc.localDescription.sdp,
        });
      }
    } catch (err) {
      console.error(`Failed to create offer for peer ${peerId}:`, err);
    }
  }

  private async handleOffer(peerId: string, sdp: string): Promise<void> {
    if (!this.currentChannelId) return;
    const displayName = this.peerDisplayNames.get(peerId) || 'Kullanıcı';

    const existing = this.peers.get(peerId);
    // Both sides sent an offer at once: the leading side ignores the other one
    const isCollision = existing?.signalingState === 'have-local-offer';
    if (isCollision && this.isLeadingPeer(peerId)) return;

    // The other side rebuilt its connection, so ours has nothing to talk to anymore
    const knownSdp = existing?.remoteDescription?.sdp;
    if (knownSdp && sdpFingerprint(knownSdp) !== sdpFingerprint(sdp)) {
      this.closePeer(peerId);
    }

    let pc: RTCPeerConnection;
    try {
      pc = this.getOrCreatePeerConnection(peerId, displayName);
    } catch {
      return;
    }

    // Ensure local audio and video tracks are attached before answer
    this.syncTracks(pc, peerId);

    try {
      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }));
      if (!this.currentChannelId) {
        try {
          pc.close();
        } catch {
          // Ignore
        }
        return;
      }

      // Drain queued ICE candidates safely
      const pending = this.pendingCandidates.get(peerId) ?? [];
      for (const cand of pending) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (candErr) {
          console.warn(`[Echo WebRTC] Failed to add queued ICE candidate for ${peerId}:`, candErr);
        }
      }
      this.pendingCandidates.delete(peerId);

      const answer = await pc.createAnswer();
      if (!this.currentChannelId) {
        try {
          pc.close();
        } catch {
          // Ignore
        }
        return;
      }

      await pc.setLocalDescription(answer);

      if (this.currentChannelId && pc.localDescription) {
        wsService.sendVoiceSignal(this.currentChannelId, peerId, {
          type: 'answer',
          sdp: pc.localDescription.sdp,
        });
      }

      // Our own offer was rolled back; send it again so its changes (e.g. camera) are not lost
      if (isCollision) await this.initiateOffer(peerId, displayName);
    } catch (err) {
      console.error(`Failed to handle offer from ${peerId}:`, err);
    }
  }

  private async handleAnswer(peerId: string, sdp: string): Promise<void> {
    const pc = this.peers.get(peerId);
    if (!pc || pc.signalingState !== 'have-local-offer') return;

    try {
      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp }));

      // Drain queued ICE candidates safely
      const pending = this.pendingCandidates.get(peerId) ?? [];
      for (const cand of pending) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (candErr) {
          console.warn(`[Echo WebRTC] Failed to add queued ICE candidate for ${peerId}:`, candErr);
        }
      }
      this.pendingCandidates.delete(peerId);
    } catch (err) {
      console.error(`Failed to handle answer from ${peerId}:`, err);
    }
  }

  private async handleCandidate(
    peerId: string,
    candidateData: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null },
  ): Promise<void> {
    if (!candidateData.candidate || candidateData.candidate.trim().length === 0) return;

    const pc = this.peers.get(peerId);

    const candidateInit: RTCIceCandidateInit = {
      candidate: candidateData.candidate,
      sdpMid: candidateData.sdpMid,
      sdpMLineIndex: candidateData.sdpMLineIndex,
    };

    if (pc && pc.remoteDescription && pc.remoteDescription.type) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
      } catch (err) {
        console.warn(`Failed to add ICE candidate for ${peerId}:`, err);
      }
    } else {
      // Queue until remote description is set
      const list = this.pendingCandidates.get(peerId) ?? [];
      list.push(candidateInit);
      this.pendingCandidates.set(peerId, list);
    }
  }

  private getOrCreatePeerConnection(peerId: string, displayName: string): RTCPeerConnection {
    if (!this.currentChannelId) {
      throw new Error('[Echo WebRTC] Cannot create peer connection when not in a voice channel');
    }

    let pc = this.peers.get(peerId);
    if (pc) return pc;

    this.iceServers = iceServersService.getIceServers();
    const hasTurn = this.iceServers.some((s) => {
      const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
      return urls.some((u) => u.startsWith('turn:') || u.startsWith('turns:'));
    });
    console.log(`[Echo WebRTC] [CONNECTING] Peer: ${peerId} (${displayName})`);
    console.log(
      `[Echo WebRTC] [CONNECTING] TURN configured: ${hasTurn ? 'YES (Relay candidate available)' : 'NO - ONLY STUN! (Will fail on symmetric NAT / firewalls)'}`,
    );

    pc = new RTCPeerConnection({
      iceServers: this.iceServers,
    });

    this.peers.set(peerId, pc);
    this.peerDisplayNames.set(peerId, displayName);
    if (!peerId.startsWith('bot-')) {
      const sounds = new PeerSounds(pc, (kind) => {
        const output = this.soundOutput(peerId);
        this.applyPeerSoundGain(peerId, kind);
        return output;
      });
      this.peerSounds.set(peerId, sounds);
    }
    this.schedulePeerRecovery(peerId, pc, PEER_CONNECT_TIMEOUT_MS);

    // Synchronize local tracks (audio and camera video)
    this.syncTracks(pc, peerId);

    // ICE Candidate generation (only non-empty candidates)
    pc.onicecandidate = (event) => {
      if (event.candidate && event.candidate.candidate && this.currentChannelId) {
        wsService.sendVoiceSignal(this.currentChannelId, peerId, {
          type: 'candidate',
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      }
    };

    // Remote track reception (audio or video)
    pc.ontrack = (event) => {
      console.log(
        `[Echo WebRTC] Received remote track (${event.track.kind}) from peer: ${peerId}, id: ${event.track.id}, enabled: ${event.track.enabled}`,
      );
      // If we already left the channel, STOP track immediately and NEVER play audio!
      if (!this.currentChannelId) {
        if (event.track) {
          try {
            event.track.stop();
          } catch {
            // Ignore
          }
        }
        return;
      }

      if (event.track.kind === 'video') {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        useVoiceStore.getState().setPeerCameraStream(peerId, stream);
        event.track.onended = () => {
          useVoiceStore.getState().removePeerCameraStream(peerId);
        };
        return;
      }

      let audio = this.peerAudioElements.get(peerId);
      if (!audio) {
        audio = new Audio();
        audio.setAttribute('data-echo-peer', peerId);
        audio.autoplay = true;
        audio.style.display = 'none';
        document.body.appendChild(audio);
        this.peerAudioElements.set(peerId, audio);
      }
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      audio.srcObject = remoteStream;
      audio.muted = true; // WebAudio GainNode handles output to bypass Chromium MediaStream volume limitations

      if (!this.peerAudioContext || this.peerAudioContext.state === 'closed') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.peerAudioContext = new AudioCtx();
      }
      if (this.peerAudioContext.state === 'suspended') {
        void this.peerAudioContext.resume();
      }

      // Route remote stream through Web Audio GainNode for reliable volume scaling (0% to 200%) & instant muting
      let gainNode = this.peerGainNodes.get(peerId);
      if (!gainNode) {
        try {
          const source = this.peerAudioContext.createMediaStreamSource(remoteStream);
          gainNode = this.peerAudioContext.createGain();
          source.connect(gainNode);
          connectPeerOutput(gainNode, this.peerAudioContext);
          this.peerGainNodes.set(peerId, gainNode);
        } catch (err) {
          console.warn(
            '[Echo WebRTC] createMediaStreamSource failed, falling back to audio element:',
            err,
          );
          audio.muted = false;
        }
      }

      this.applyPeerGain(peerId);

      // Apply output device if set
      const sinkId =
        !this.selectedOutputDeviceId || this.selectedOutputDeviceId === 'default'
          ? ''
          : this.selectedOutputDeviceId;
      if (
        sinkId &&
        typeof (audio as unknown as { setSinkId?: (id: string) => Promise<void> }).setSinkId ===
          'function'
      ) {
        (audio as unknown as { setSinkId: (id: string) => Promise<void> })
          .setSinkId(sinkId)
          .catch((err: unknown) => console.warn('setSinkId error:', err));
      }
      if (
        sinkId &&
        this.peerAudioContext &&
        typeof (this.peerAudioContext as unknown as { setSinkId?: (id: string) => Promise<void> })
          .setSinkId === 'function'
      ) {
        (this.peerAudioContext as unknown as { setSinkId: (id: string) => Promise<void> })
          .setSinkId(sinkId)
          .catch((err: unknown) => console.warn('AudioContext setSinkId error:', err));
      }

      void audio.play().catch((e) => console.warn('[Echo WebRTC] Audio play prevented:', e));
    };

    pc.onconnectionstatechange = () => {
      console.log(`[Echo WebRTC] Peer ${peerId} connectionState:`, pc?.connectionState);
      this.updateConnectionStatusGate();
      if (!pc) return;
      if (pc.connectionState === 'connected') {
        this.clearPeerRecovery(peerId);
      } else if (pc.connectionState === 'failed') {
        this.schedulePeerRecovery(peerId, pc, PEER_RETRY_DELAY_MS);
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log(`[Echo WebRTC] Peer ${peerId} iceConnectionState:`, pc?.iceConnectionState);
      this.updateConnectionStatusGate();
    };

    return pc;
  }

  /** We hear that we joined only once the others can be heard, not when the server lets us in. */
  private announceConnected(): void {
    if (!this.isJoinConfirmed || this.hasConnected) return;
    this.hasConnected = true;
    this.sendOwnState();
    const ownSound = getVoiceSound('join');
    if (ownSound) soundService.playVoiceSound(ownSound);
    else soundService.play('join');
  }

  updateConnectionStatusGate(): void {
    if (!this.currentChannelId) return;
    const voiceStore = useVoiceStore.getState();

    const participants = voiceStore.channelParticipants[this.currentChannelId] || [];
    const myUserId = useAuthStore.getState().identity?.userId;
    // Filter out self and any bot accounts (bots must never affect room connection state)
    const otherHumans = participants.filter(
      (p) => p.userId !== myUserId && !p.isBot && !p.userId.startsWith('bot-'),
    );

    // If nobody else is in the room, an active mic stream is all we need
    if (otherHumans.length === 0) {
      if (this.localStream) {
        voiceStore.setConnected(this.currentChannelId);
        this.announceConnected();
      }
      return;
    }

    // With others in the room, "connected" must mean that audio can actually reach someone
    const humanPeers = Array.from(this.peers.entries())
      .filter(([peerId]) => !peerId.startsWith('bot-'))
      .map(([, pc]) => pc);
    if (humanPeers.some((pc) => pc.connectionState === 'connected')) {
      voiceStore.setConnected(this.currentChannelId);
      this.announceConnected();
    } else if (
      voiceStore.connectionStatus === 'connected' &&
      humanPeers.some((pc) => pc.connectionState === 'failed')
    ) {
      useVoiceStore.setState({ connectionStatus: 'connecting' });
    }
  }

  updateAudioTrackState(): void {
    const store = useVoiceStore.getState();
    const isMuted =
      this.isPushMuted ||
      store.audioState === UserAudioState.MUTED ||
      store.audioState === UserAudioState.DEAFENED ||
      store.isMuted ||
      store.isDeafened;
    const canTransmit = !isMuted && (store.inputMode === 'vad' || store.isPttActive);

    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = canTransmit;
      });
    }
    if (this.rawLocalStream) {
      this.rawLocalStream.getAudioTracks().forEach((t) => {
        t.enabled = canTransmit;
      });
    }

    if (!canTransmit && (this.lastSpeakingState || store.isSpeaking)) {
      if (this.speakingSilenceTimer) {
        clearTimeout(this.speakingSilenceTimer);
        this.speakingSilenceTimer = null;
      }
      this.setLocalSpeaking(false);
    }
  }

  setPttActive(active: boolean): void {
    const store = useVoiceStore.getState();
    if (store.isPttActive === active) return;
    store.setPttActive(active);
    this.updateAudioTrackState();

    if (store.inputMode === 'ptt' && !this.isPushMuted && !store.isMuted && !store.isDeafened) {
      this.setLocalSpeaking(active);
    }
  }

  /** Silences the microphone as long as a key is held, without changing the mute button. */
  setPushMuted(isHeld: boolean): void {
    if (this.isPushMuted === isHeld) return;
    this.isPushMuted = isHeld;
    this.updateAudioTrackState();
  }

  setInputMode(mode: 'vad' | 'ptt'): void {
    const store = useVoiceStore.getState();
    store.setInputMode(mode);
    this.updateAudioTrackState();
  }

  toggleMute(): void {
    const store = useVoiceStore.getState();
    const myUserId = useAuthStore.getState().identity?.userId;
    const isCurrentlyMutedOrDeafened =
      store.audioState === UserAudioState.MUTED ||
      store.audioState === UserAudioState.DEAFENED ||
      store.isMuted ||
      store.isDeafened;

    const nextAudioState = isCurrentlyMutedOrDeafened ? UserAudioState.IDLE : UserAudioState.MUTED;

    store.setAudioState(nextAudioState, myUserId);
    this.updateAudioTrackState();
    soundService.play(isCurrentlyMutedOrDeafened ? 'unmute' : 'mute');

    if (this.currentChannelId) {
      wsService.sendVoiceState(this.currentChannelId, {
        ...this.clipState(),
        muted: nextAudioState === UserAudioState.MUTED,
        deafened: false,
        speaking: false,
      });
    }
  }

  toggleDeafen(): void {
    const store = useVoiceStore.getState();
    const myUserId = useAuthStore.getState().identity?.userId;
    const isCurrentlyDeafened = store.audioState === UserAudioState.DEAFENED || store.isDeafened;

    const nextAudioState = isCurrentlyDeafened ? UserAudioState.IDLE : UserAudioState.DEAFENED;

    store.setAudioState(nextAudioState, myUserId);
    this.updateAudioTrackState();

    soundService.play(isCurrentlyDeafened ? 'unmute' : 'mute');

    // Mute/unmute all remote audio elements
    const shouldMutePeers = nextAudioState === UserAudioState.DEAFENED;
    this.peerAudioElements.forEach((_, peerId) => {
      this.applyPeerGain(peerId);
    });

    if (this.currentChannelId) {
      wsService.sendVoiceState(this.currentChannelId, {
        ...this.clipState(),
        muted: shouldMutePeers,
        deafened: shouldMutePeers,
        speaking: false,
      });
    }
  }

  private setupVAD(stream: MediaStream): void {
    // 1. Clean up any existing VAD interval, silence timer, and audioContext
    if (this.vadInterval) {
      clearInterval(this.vadInterval);
      this.vadInterval = null;
    }
    if (this.speakingSilenceTimer) {
      clearTimeout(this.speakingSilenceTimer);
      this.speakingSilenceTimer = null;
    }
    if (this.audioContext) {
      try {
        void this.audioContext.close();
      } catch {
        // Ignore
      }
      this.audioContext = null;
      this.analyser = null;
    }

    if (!this.currentChannelId) return;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx();
      if (this.audioContext.state === 'suspended') {
        void this.audioContext.resume();
      }
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.2;
      source.connect(this.analyser);

      const buffer = new Float32Array(this.analyser.fftSize);

      this.vadInterval = setInterval(() => {
        if (!this.analyser || !this.currentChannelId) return;

        const store = useVoiceStore.getState();
        const canTransmit =
          !this.isPushMuted &&
          !store.isMuted &&
          !store.isDeafened &&
          (store.inputMode === 'vad' || store.isPttActive);

        this.analyser.getFloatTimeDomainData(buffer);

        // Calculate Root Mean Square (RMS)
        let sum = 0;
        for (let i = 0; i < buffer.length; i++) {
          sum += buffer[i]! * buffer[i]!;
        }
        const rms = Math.sqrt(sum / buffer.length);

        // Always update live microphone audio level for the UI meter
        setMicLevel(canTransmit ? rms * 12 : 0);

        if (!canTransmit) {
          if (this.lastSpeakingState) {
            this.setLocalSpeaking(false);
          }
          return;
        }

        // In PTT mode, speaking state is driven directly by PTT button activation
        if (store.inputMode === 'ptt') {
          if (!this.lastSpeakingState && store.isPttActive) {
            this.setLocalSpeaking(true);
          }
          return;
        }

        const threshold = 0.008; // High-sensitivity detection for normal and quiet microphones

        if (rms > threshold) {
          if (this.speakingSilenceTimer) {
            clearTimeout(this.speakingSilenceTimer);
            this.speakingSilenceTimer = null;
          }
          if (!this.lastSpeakingState) {
            this.setLocalSpeaking(true);
          }
        } else {
          // Delay turning off speaking by 350ms to prevent flickering
          if (this.lastSpeakingState && !this.speakingSilenceTimer) {
            this.speakingSilenceTimer = setTimeout(() => {
              this.setLocalSpeaking(false);
              this.speakingSilenceTimer = null;
            }, 350);
          }
        }
      }, 60);
    } catch (err) {
      console.warn('VAD setup failed:', err);
    }
  }

  private setLocalSpeaking(speaking: boolean): void {
    const store = useVoiceStore.getState();
    const isMutedOrDeafened =
      store.audioState === UserAudioState.MUTED ||
      store.audioState === UserAudioState.DEAFENED ||
      store.isMuted ||
      store.isDeafened;

    // Prevent speaking conflict while muted or deafened
    if (speaking && isMutedOrDeafened) {
      this.lastSpeakingState = false;
      return;
    }

    this.lastSpeakingState = speaking;
    const myUserId = useAuthStore.getState().identity?.userId;
    store.setSpeaking(speaking, myUserId);

    if (this.currentChannelId) {
      wsService.sendVoiceState(this.currentChannelId, {
        ...this.clipState(),
        muted: store.isMuted,
        deafened: store.isDeafened,
        speaking,
      });
    }
  }

  private startDiagnostics(): void {
    this.diagnosticsInterval = setInterval(() => {
      void this.pollDiagnostics();
    }, 1500);
  }

  private async pollDiagnostics(): Promise<void> {
    if (this.peers.size === 0) {
      useVoiceStore.getState().setPingMs(0);
      return;
    }

    const diags: Record<string, PeerDiagnosticsStats> = {};
    let totalRtt = 0;
    let rttCount = 0;

    for (const [peerId, pc] of this.peers.entries()) {
      const displayName = this.peerDisplayNames.get(peerId) || 'Kullanıcı';

      let candidateType: 'host' | 'srflx' | 'relay' | 'unknown' = 'unknown';
      let localCandidateType: string | undefined;
      let remoteCandidateType: string | undefined;
      let rttMs = 0;
      let packetsLost = 0;
      let fractionLost = 0;
      let bitrateKbps = 0;
      let audioLevel = 0;

      try {
        const stats = await pc.getStats();

        // 1. Find nominated / succeeded candidate-pair
        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            (report.state === 'succeeded' || report.nominated)
          ) {
            rttMs = Math.round((report.currentRoundTripTime || 0) * 1000);
            if (rttMs > 0) {
              totalRtt += rttMs;
              rttCount++;
            }

            const localCandidate = stats.get(report.localCandidateId);
            const remoteCandidate = stats.get(report.remoteCandidateId);

            localCandidateType = localCandidate?.candidateType;
            remoteCandidateType = remoteCandidate?.candidateType;

            if (remoteCandidate?.candidateType) {
              candidateType = remoteCandidate.candidateType as 'host' | 'srflx' | 'relay';
            } else if (localCandidate?.candidateType) {
              candidateType = localCandidate.candidateType as 'host' | 'srflx' | 'relay';
            }
          }

          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            packetsLost = report.packetsLost || 0;
            fractionLost = report.fractionLost || 0;
            audioLevel = report.audioLevel || 0;

            const now = report.timestamp;
            const bytes = report.bytesReceived || 0;
            const prev = this.prevStats.get(peerId);

            if (prev && now > prev.timestamp) {
              const deltaBytes = bytes - prev.bytesReceived;
              const deltaSec = (now - prev.timestamp) / 1000;
              bitrateKbps = Math.round((deltaBytes * 8) / deltaSec / 1000);
            }

            this.prevStats.set(peerId, { bytesReceived: bytes, timestamp: now });
          }
        });
      } catch (err) {
        console.warn('Failed to get stats for peer:', peerId, err);
      }

      diags[peerId] = {
        peerId,
        displayName,
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        candidateType,
        localCandidateType,
        remoteCandidateType,
        rttMs,
        packetsLost,
        fractionLost,
        bitrateKbps,
        audioLevel,
      };
    }

    useVoiceStore.getState().setDiagnostics(diags);

    if (rttCount > 0) {
      useVoiceStore.getState().setPingMs(Math.round(totalRtt / rttCount));
    }
  }

  async getAudioDevices(): Promise<{ inputs: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] }> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return {
        inputs: devices.filter((d) => d.kind === 'audioinput'),
        outputs: devices.filter((d) => d.kind === 'audiooutput'),
      };
    } catch {
      return { inputs: [], outputs: [] };
    }
  }

  getAudioProcessingSettings(): AudioProcessingSettings {
    return { ...this.audioProcessing };
  }

  getAudioConstraints(deviceId?: string | null): MediaTrackConstraints {
    const devId = deviceId !== undefined ? deviceId : this.selectedInputDeviceId;
    const isAiActive = this.audioProcessing.noiseSuppressionMode === 'ai';
    const useStandardNs = this.audioProcessing.noiseSuppressionMode === 'standard';
    const useAgc = !isAiActive && this.audioProcessing.autoGainControl;

    // When AI neural denoiser is active, disable Chromium's legacy NS and AGC
    // so GTCRN receives clean, uncolored speech.
    const constraints: MediaTrackConstraints = {
      echoCancellation: this.audioProcessing.echoCancellation,
      noiseSuppression: useStandardNs,
      autoGainControl: useAgc,
    };

    Object.assign(constraints, {
      googEchoCancellation: this.audioProcessing.echoCancellation,
      googAutoGainControl: useAgc,
      googNoiseSuppression: useStandardNs,
    });

    if (devId && devId !== 'default') {
      constraints.deviceId = { exact: devId };
    }
    return constraints;
  }

  private async attachRNNoiseToLocalStream(rawStream: MediaStream): Promise<MediaStreamTrack> {
    if (this.rnnoiseProcessorInstance) {
      this.rnnoiseProcessorInstance.destroy();
      this.rnnoiseProcessorInstance = null;
    }
    if (this.rawLocalStream && this.rawLocalStream !== rawStream) {
      this.rawLocalStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
    }
    this.rawLocalStream = rawStream;
    const rawTrack = rawStream.getAudioTracks()[0];
    if (!rawTrack) {
      throw new Error('Mikrofon ses izi (audio track) bulunamadı');
    }

    // Hardware events fire on the raw track, never on the processed one
    useVoiceStore.getState().setIsMicUnavailable(rawTrack.muted);
    rawTrack.onmute = () => useVoiceStore.getState().setIsMicUnavailable(true);
    rawTrack.onunmute = () => useVoiceStore.getState().setIsMicUnavailable(false);
    rawTrack.onended = () => {
      console.warn('[Echo WebRTC] Microphone was lost, switching to an available one...');
      if (this.rawLocalStream === rawStream) void this.reacquireLocalAudio();
    };

    let processor: RNNoiseProcessorInstance | null = null;
    try {
      processor = await createRNNoiseProcessor(
        rawTrack,
        this.audioProcessing.noiseSuppressionMode === 'ai',
      );
      console.log('[Echo WebRTC] Attached RNNoise AI processor to microphone track.');
    } catch (rnnoiseErr) {
      console.warn(
        '[Echo WebRTC] Failed to initialize RNNoise processor, falling back to raw audio:',
        rnnoiseErr,
      );
    }

    // The call ended or another microphone was opened while the processor was loading
    if (this.rawLocalStream !== rawStream) {
      processor?.destroy();
      rawStream.getTracks().forEach((t) => t.stop());
      throw new Error('Microphone setup was superseded');
    }
    this.rnnoiseProcessorInstance = processor;
    const activeTrack = processor?.destinationTrack ?? rawTrack;
    return activeTrack;
  }

  async updateAudioProcessingSettings(
    newSettings: Partial<AudioProcessingSettings>,
  ): Promise<void> {
    this.audioProcessing = { ...this.audioProcessing, ...newSettings };
    try {
      localStorage.setItem('echo_audio_processing', JSON.stringify(this.audioProcessing));
    } catch {
      // Ignore
    }

    if (newSettings.noiseSuppressionMode !== undefined) {
      const enableAi = newSettings.noiseSuppressionMode === 'ai';
      this.rnnoiseProcessorInstance?.setEnabled(enableAi);
      this.testMicRnnoiseInstance?.setEnabled(enableAi);
      console.log('[Echo WebRTC] Live updated AI denoise state to:', enableAi);
    }

    // Apply constraints to the underlying hardware mic track (not the synthetic AudioWorklet output track)
    const liveMicTrack =
      this.rawLocalStream?.getAudioTracks()[0] ?? this.localStream?.getAudioTracks()[0];
    if (liveMicTrack) {
      try {
        await liveMicTrack.applyConstraints(this.getAudioConstraints());
        console.log(
          '[Echo WebRTC] Applied audio processing constraints live:',
          this.audioProcessing,
        );
      } catch (err) {
        console.warn(
          '[Echo WebRTC] Failed to apply audio constraints dynamically, will re-acquire:',
          err,
        );
        void this.reacquireLocalAudio();
      }
    }

    const testMicTrack =
      this.rawTestMicStream?.getAudioTracks()[0] ?? this.testMicStream?.getAudioTracks()[0];
    if (testMicTrack) {
      try {
        await testMicTrack.applyConstraints(this.getTestMicConstraints());
        console.log(
          '[Echo WebRTC] Applied audio processing constraints to test mic live:',
          this.audioProcessing,
        );
      } catch (err) {
        console.warn(
          '[Echo WebRTC] Failed to apply audio constraints to test mic dynamically:',
          err,
        );
      }
    }
  }

  private async reacquireLocalAudio(): Promise<void> {
    if (!this.currentChannelId || this.isReacquiringMic) return;
    this.isReacquiringMic = true;
    try {
      const audioConstraints = this.getAudioConstraints();

      let newStream: MediaStream;
      try {
        newStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
      } catch {
        this.selectedInputDeviceId = null;
        newStream = await navigator.mediaDevices.getUserMedia({
          audio: this.getAudioConstraints(null),
          video: false,
        });
      }

      const rawTrack = newStream.getAudioTracks()[0];
      if (!rawTrack) return;

      const newTrack = await this.attachRNNoiseToLocalStream(newStream);

      // Replace audio track across all active peer connections
      for (const pc of this.peers.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
        if (sender) {
          await sender.replaceTrack(newTrack);
        }
      }
      this.dropClip();

      if (this.localStream) {
        this.localStream.getAudioTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        });
      }
      this.localStream = new MediaStream([newTrack]);
      this.updateAudioTrackState();
      this.setupVAD(this.localStream);

      console.log('[Echo WebRTC] Successfully re-acquired local audio stream.');
    } catch (err) {
      console.error('[Echo WebRTC] Failed to re-acquire local audio:', err);
    } finally {
      this.isReacquiringMic = false;
    }
  }

  async setInputDevice(deviceId: string): Promise<void> {
    this.selectedInputDeviceId = deviceId;
    try {
      if (deviceId) {
        localStorage.setItem('echo_voice_input_device', deviceId);
      } else {
        localStorage.removeItem('echo_voice_input_device');
      }
    } catch {
      // Ignore
    }

    if (this.localStream && this.currentChannelId) {
      try {
        const audioConstraints = this.getAudioConstraints(deviceId);

        const newStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });

        const rawTrack = newStream.getAudioTracks()[0];
        if (rawTrack) {
          const newTrack = await this.attachRNNoiseToLocalStream(newStream);
          for (const pc of this.peers.values()) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
            if (sender) {
              await sender.replaceTrack(newTrack);
            }
          }
          this.dropClip();
          if (this.localStream) {
            this.localStream.getAudioTracks().forEach((t) => {
              try {
                t.stop();
              } catch {
                // Ignore
              }
            });
          }
          this.localStream = new MediaStream([newTrack]);
          this.updateAudioTrackState();
          this.setupVAD(this.localStream);
        }
      } catch (err) {
        console.warn('Failed to switch input device:', err);
      }
    }
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    this.selectedOutputDeviceId = deviceId;
    try {
      if (deviceId) {
        localStorage.setItem('echo_voice_output_device', deviceId);
      } else {
        localStorage.removeItem('echo_voice_output_device');
      }
    } catch {
      // Ignore
    }

    const sinkId = !deviceId || deviceId === 'default' ? '' : deviceId;

    for (const audio of this.peerAudioElements.values()) {
      if (
        typeof (audio as unknown as { setSinkId?: (id: string) => Promise<void> }).setSinkId ===
        'function'
      ) {
        try {
          await (audio as unknown as { setSinkId: (id: string) => Promise<void> }).setSinkId(
            sinkId,
          );
        } catch (err) {
          console.warn('Failed to setSinkId on audio element:', err);
        }
      }
    }

    if (
      this.testMicAudioEl &&
      typeof (this.testMicAudioEl as unknown as { setSinkId?: (id: string) => Promise<void> })
        .setSinkId === 'function'
    ) {
      try {
        await (
          this.testMicAudioEl as unknown as { setSinkId: (id: string) => Promise<void> }
        ).setSinkId(sinkId);
      } catch (err) {
        console.warn('Failed to setSinkId on test mic audio element:', err);
      }
    }

    if (
      this.peerAudioContext &&
      typeof (this.peerAudioContext as unknown as { setSinkId?: (id: string) => Promise<void> })
        .setSinkId === 'function'
    ) {
      try {
        await (
          this.peerAudioContext as unknown as { setSinkId: (id: string) => Promise<void> }
        ).setSinkId(sinkId);
      } catch (err) {
        console.warn('Failed to setSinkId on peerAudioContext:', err);
      }
    }
  }

  applyPeerGain(peerId: string): void {
    const audio = this.peerAudioElements.get(peerId);
    const gainNode = this.peerGainNodes.get(peerId);

    if (this.peerAudioContext && this.peerAudioContext.state === 'suspended') {
      void this.peerAudioContext.resume();
    }

    const store = useVoiceStore.getState();
    const isDeafened = store.isDeafened;
    const isPeerMuted = Boolean(store.peerMuted[peerId]);
    const userVolumeMultiplier = store.peerVolumes[peerId] ?? 1.0; // 0.0 to 2.0 (0% to 200%)
    const sounds = this.peerSounds.get(peerId);
    if (sounds?.playingKind) this.applyPeerSoundGain(peerId, sounds.playingKind);
    // Only an older version mixes its sounds into the voice.
    const sender = sounds?.isOpen
      ? undefined
      : Object.values(store.channelParticipants)
          .flat()
          .find((p) => p.userId === peerId && p.playingSound);
    const kind = sender?.playingEffect ? 'effects' : 'personal';
    const soundLevel = sender
      ? useSoundLevelStore.getState()[kind] * getPeerSoundLevel(peerId, kind)
      : 1;

    const targetGain =
      isDeafened || isPeerMuted
        ? 0.0
        : peerVolumeToGain(userVolumeMultiplier) * soundLevel * this.outputVolume;

    if (gainNode) {
      try {
        const now = this.peerAudioContext?.currentTime ?? 0;
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(targetGain, now);
        setPeerLimiting(gainNode, targetGain > 1, now);
      } catch (err) {
        console.warn('[Echo WebRTC] Failed to set gain on GainNode:', err);
      }
    }

    if (audio) {
      // The gain node already plays this peer; an unmuted element would play it a second time
      audio.muted = Boolean(gainNode) || targetGain === 0;
      audio.volume = Math.max(0, Math.min(1.0, targetGain));
    }
  }

  private applyPeerSoundGain(peerId: string, kind: PeerSoundKind): void {
    const gain = this.peerSoundGains.get(peerId);
    if (!gain) return;
    const { isDeafened, peerMuted, peerVolumes } = useVoiceStore.getState();
    const level =
      isDeafened || peerMuted[peerId]
        ? 0
        : peerVolumeToGain(peerVolumes[peerId] ?? 1) *
          useSoundLevelStore.getState()[kind] *
          getPeerSoundLevel(peerId, kind) *
          this.outputVolume;
    const now = gain.context.currentTime;
    gain.gain.setValueAtTime(level, now);
    setPeerLimiting(gain, level > 1, now);
  }

  setPeerVolume(userId: string, volume: number): void {
    useVoiceStore.getState().setPeerVolume(userId, volume);
    this.applyPeerGain(userId);
  }

  setPeerSoundLevel(userId: string, kind: PeerSoundKind, level: number): void {
    setPeerSoundLevel(userId, kind, level);
    this.applyPeerGain(userId);
  }

  setPeerMuted(userId: string, muted: boolean): void {
    useVoiceStore.getState().setPeerMuted(userId, muted);
    this.applyPeerGain(userId);
  }

  applyAllPeerGains(): void {
    const allPeers = new Set([...this.peerAudioElements.keys(), ...this.peerGainNodes.keys()]);
    allPeers.forEach((peerId) => this.applyPeerGain(peerId));
  }

  setOutputVolume(volume: number): void {
    this.outputVolume = Math.max(0, Math.min(1, volume));
    this.applyAllPeerGains();
    if (this.testMicAudioEl) {
      this.testMicAudioEl.volume = this.outputVolume;
    }
  }

  getOutputVolume(): number {
    return this.outputVolume;
  }

  getInputDeviceId(): string | null {
    return this.selectedInputDeviceId;
  }

  getOutputDeviceId(): string | null {
    return this.selectedOutputDeviceId;
  }

  /**
   * Hearing yourself during the microphone test makes the echo canceller treat your own voice
   * as an echo and cut it, so it stays off for as long as the test plays the voice back.
   */
  private getTestMicConstraints(): MediaTrackConstraints {
    const constraints = this.getAudioConstraints();
    if (!this.isTestMicLoopback) return constraints;
    return Object.assign(constraints, { echoCancellation: false, googEchoCancellation: false });
  }

  testMicrophone(onLevel: (rms: number) => void, enableLoopback: boolean = true): () => void {
    this.isTestMicLoopback = enableLoopback;
    let active = true;
    let testAudioContext: AudioContext | null = null;
    let rawStream: MediaStream | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;
    let audioEl: HTMLAudioElement | null = null;

    void (async () => {
      try {
        const constraints: MediaStreamConstraints = {
          audio: this.getTestMicConstraints(),
          video: false,
        };
        rawStream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!active) {
          rawStream.getTracks().forEach((t) => t.stop());
          return;
        }

        this.rawTestMicStream = rawStream;
        const rawTrack = rawStream.getAudioTracks()[0];

        if (this.testMicRnnoiseInstance) {
          this.testMicRnnoiseInstance.destroy();
          this.testMicRnnoiseInstance = null;
        }

        let activeStream = rawStream;
        if (rawTrack) {
          try {
            this.testMicRnnoiseInstance = await createRNNoiseProcessor(
              rawTrack,
              this.audioProcessing.noiseSuppressionMode === 'ai',
            );
            activeStream = this.testMicRnnoiseInstance.destinationStream;
            console.log('[Echo WebRTC] Attached RNNoise AI processor to test microphone.');
          } catch (err) {
            console.warn('[Echo WebRTC] Failed to attach RNNoise to test mic:', err);
          }
        }

        if (!active) {
          if (this.testMicRnnoiseInstance) {
            this.testMicRnnoiseInstance.destroy();
            this.testMicRnnoiseInstance = null;
          }
          rawStream.getTracks().forEach((t) => t.stop());
          return;
        }

        this.testMicStream = activeStream;

        // Loopback: play audio back into user's headphones/speakers with noise cancellation applied
        audioEl = new Audio();
        audioEl.setAttribute('data-echo-test-mic', 'true');
        audioEl.autoplay = true;
        audioEl.muted = !enableLoopback;
        audioEl.volume = this.outputVolume;
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);
        audioEl.srcObject = activeStream;
        this.testMicAudioEl = audioEl;

        if (
          this.selectedOutputDeviceId &&
          typeof (audioEl as unknown as { setSinkId?: (id: string) => Promise<void> }).setSinkId ===
            'function'
        ) {
          const sinkId =
            this.selectedOutputDeviceId === 'default' ? '' : this.selectedOutputDeviceId;
          (audioEl as unknown as { setSinkId: (id: string) => Promise<void> })
            .setSinkId(sinkId)
            .catch((err: unknown) => console.warn('[Echo WebRTC] Test mic setSinkId error:', err));
        }

        void audioEl
          .play()
          .catch((e) => console.warn('[Echo WebRTC] Test mic audio play prevented:', e));

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        testAudioContext = new AudioCtx();
        const source = testAudioContext.createMediaStreamSource(activeStream);
        const analyser = testAudioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const buffer = new Float32Array(analyser.fftSize);
        interval = setInterval(() => {
          if (!active) return;
          analyser.getFloatTimeDomainData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i++) {
            sum += buffer[i]! * buffer[i]!;
          }
          const rms = Math.sqrt(sum / buffer.length);
          onLevel(Math.min(1, rms * 5));
        }, 50);
      } catch (err) {
        console.warn('Mic test error:', err);
      }
    })();

    return () => {
      active = false;
      this.testMicStream = null;
      if (this.testMicRnnoiseInstance) {
        this.testMicRnnoiseInstance.destroy();
        this.testMicRnnoiseInstance = null;
      }
      if (this.rawTestMicStream) {
        this.rawTestMicStream.getTracks().forEach((t) => t.stop());
        this.rawTestMicStream = null;
      }
      if (this.testMicAudioEl) {
        try {
          this.testMicAudioEl.pause();
          this.testMicAudioEl.srcObject = null;
          this.testMicAudioEl.remove();
        } catch {
          // Ignore
        }
        this.testMicAudioEl = null;
      }
      if (interval) clearInterval(interval);
      if (testAudioContext) void testAudioContext.close();
      onLevel(0);
    };
  }

  getLocalCameraStream(): MediaStream | null {
    return this.localCameraStream;
  }

  getVideoDeviceId(): string | null {
    return this.selectedVideoDeviceId;
  }

  async getVideoDevices(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  async setVideoDevice(deviceId: string): Promise<void> {
    this.selectedVideoDeviceId = deviceId;
    if (this.localCameraStream && this.currentChannelId) {
      try {
        const newStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { max: 24 },
          },
        });

        const newTrack = newStream.getVideoTracks()[0];
        if (newTrack) {
          for (const pc of this.peers.values()) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) {
              await sender.replaceTrack(newTrack);
            }
          }
          this.localCameraStream.getVideoTracks().forEach((t) => t.stop());
          this.localCameraStream = newStream;
          useVoiceStore.getState().setPeerCameraStream('local', newStream);
          const myUserId = useAuthStore.getState().identity?.userId;
          if (myUserId) {
            useVoiceStore.getState().setPeerCameraStream(myUserId, newStream);
          }
        }
      } catch (err) {
        console.warn('Failed to switch video device:', err);
      }
    }
  }

  testCamera(videoElement: HTMLVideoElement): () => void {
    let active = true;
    let stream: MediaStream | null = null;

    void (async () => {
      try {
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { max: 24 },
            ...(this.selectedVideoDeviceId
              ? { deviceId: { exact: this.selectedVideoDeviceId } }
              : {}),
          },
        };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoElement.srcObject = stream;
        void videoElement.play().catch((e) => console.warn('Test camera play error:', e));
      } catch (err) {
        console.warn('Camera test error:', err);
      }
    })();

    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      videoElement.srcObject = null;
    };
  }

  async toggleCamera(enable?: boolean): Promise<boolean> {
    const shouldEnable = enable === undefined ? !this.localCameraStream : enable;
    const voiceStore = useVoiceStore.getState();
    const { currentGroupId } = voiceStore;
    if (
      shouldEnable &&
      !checkMay(currentGroupId, 'useCamera', 'Bu grupta kamera açma yetkin yok.')
    ) {
      return false;
    }

    if (shouldEnable) {
      try {
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { max: 24 },
            ...(this.selectedVideoDeviceId
              ? { deviceId: { exact: this.selectedVideoDeviceId } }
              : {}),
          },
        };

        this.localCameraStream = await navigator.mediaDevices.getUserMedia(constraints);
        const videoTrack = this.localCameraStream.getVideoTracks()[0];
        if (!videoTrack) return false;

        voiceStore.setCameraActive(true);
        voiceStore.setPeerCameraStream('local', this.localCameraStream);
        const myUserId = useAuthStore.getState().identity?.userId;
        if (myUserId) {
          voiceStore.setPeerCameraStream(myUserId, this.localCameraStream);
        }

        // Add track to each existing peer and renegotiate
        for (const [peerId, pc] of this.peers.entries()) {
          if (peerId.startsWith('bot-')) continue;
          try {
            this.syncTracks(pc, peerId);
            const displayName = this.peerDisplayNames.get(peerId) || 'Kullanıcı';
            await this.initiateOffer(peerId, displayName);
          } catch (e) {
            console.warn(`Failed to add video track or offer to peer ${peerId}:`, e);
          }
        }

        if (this.currentChannelId) {
          wsService.sendVoiceState(this.currentChannelId, {
            ...this.clipState(),
            muted: voiceStore.isMuted,
            deafened: voiceStore.isDeafened,
            speaking: voiceStore.isSpeaking,
            camera: true,
          });
        }
        return true;
      } catch (err) {
        console.error('Failed to start camera:', err);
        return false;
      }
    } else {
      if (this.localCameraStream) {
        this.localCameraStream.getTracks().forEach((t) => t.stop());
        this.localCameraStream = null;
      }

      voiceStore.setCameraActive(false);
      voiceStore.removePeerCameraStream('local');
      const myUserId = useAuthStore.getState().identity?.userId;
      if (myUserId) {
        voiceStore.removePeerCameraStream(myUserId);
      }

      // Remove video senders and renegotiate
      for (const [peerId, pc] of this.peers.entries()) {
        if (peerId.startsWith('bot-')) continue;
        try {
          const senders = pc.getSenders();
          for (const sender of senders) {
            if (sender.track?.kind === 'video') {
              pc.removeTrack(sender);
            }
          }
          const displayName = this.peerDisplayNames.get(peerId) || 'Kullanıcı';
          await this.initiateOffer(peerId, displayName);
        } catch (e) {
          console.warn(`Failed to remove video track or offer to peer ${peerId}:`, e);
        }
      }

      if (this.currentChannelId) {
        wsService.sendVoiceState(this.currentChannelId, {
          ...this.clipState(),
          muted: voiceStore.isMuted,
          deafened: voiceStore.isDeafened,
          speaking: voiceStore.isSpeaking,
          camera: false,
        });
      }
      return false;
    }
  }
}

export const webrtcService = new WebRTCVoiceService();
