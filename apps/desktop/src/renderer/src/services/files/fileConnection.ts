import { RELAY_MAX_FILE_BYTES, type FileSignal } from '@echo/shared';
import { iceServersService } from '../iceServers';

const CONNECT_TIMEOUT_MS = 25_000;
/** A connection on which nothing arrives for this long is given up. */
const SILENCE_MS = 30_000;

export interface FileConnectionOptions {
  id: string;
  session: string;
  size: number;
  /** The owner of the file makes the first offer. */
  isOwner: boolean;
  send: (signal: FileSignal) => void;
  onOpen: (channel: RTCDataChannel) => void;
  onMessage: (data: string | ArrayBuffer) => void;
  /** Once, however it ends. `hadConnected` is false when no way to the other side was found. */
  onEnd: (hadConnected: boolean) => void;
}

const isRelay = ({ urls }: RTCIceServer): boolean =>
  [urls].flat().some((url) => /^turns?:/.test(url));

/** One connection for one file between two people. */
export class FileConnection {
  readonly session: string;
  private pc: RTCPeerConnection | null = null;
  private readonly early: RTCIceCandidateInit[] = [];
  private isEnded = false;
  private hadConnected = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Signals are handled one after another, in the order in which they came. */
  private work: Promise<void>;

  constructor(private readonly options: FileConnectionOptions) {
    this.session = options.session;
    this.expectWithin(CONNECT_TIMEOUT_MS);
    this.work = this.open().catch((err: unknown) => this.fail(err));
  }

  receive(signal: FileSignal): void {
    this.work = this.work.then(() => this.handle(signal)).catch((err: unknown) => this.fail(err));
  }

  /** Called for every sign of life. */
  touch(): void {
    this.expectWithin(SILENCE_MS);
  }

  end(): void {
    if (this.isEnded) return;
    this.isEnded = true;
    clearTimeout(this.timer);
    this.pc?.close();
    this.options.onEnd(this.hadConnected);
  }

  private async open(): Promise<void> {
    const { size, isOwner, id, session, send } = this.options;
    const servers = await iceServersService.fetchIceServers();
    if (this.isEnded) return;
    const pc = new RTCPeerConnection({
      iceServers: size > RELAY_MAX_FILE_BYTES ? servers.filter((s) => !isRelay(s)) : servers,
    });
    this.pc = pc;
    pc.onicecandidate = ({ candidate }) => {
      if (candidate?.candidate) {
        const { candidate: text, sdpMid, sdpMLineIndex } = candidate;
        send({
          type: 'file-candidate',
          id,
          session,
          candidate: { candidate: text, sdpMid, sdpMLineIndex },
        });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.end();
    };
    const channel = pc.createDataChannel('file', { negotiated: true, id: 0 });
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      this.hadConnected = true;
      this.touch();
      this.options.onOpen(channel);
    };
    channel.onclose = () => this.end();
    channel.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      this.touch();
      this.options.onMessage(data);
    };
    if (isOwner) await this.describe(await pc.createOffer());
  }

  private async describe(description: RTCSessionDescriptionInit): Promise<void> {
    const { id, session, send } = this.options;
    if (!this.pc || this.isEnded) return;
    await this.pc.setLocalDescription(description);
    const type = description.type === 'offer' ? 'offer' : 'answer';
    send({ type: 'file-sdp', id, session, sdp: { type, sdp: description.sdp ?? '' } });
  }

  private async handle(signal: FileSignal): Promise<void> {
    const pc = this.pc;
    if (!pc || this.isEnded) return;
    if (signal.type === 'file-candidate') {
      if (pc.remoteDescription) await this.addCandidate(pc, signal.candidate);
      else this.early.push(signal.candidate);
    }
    if (signal.type !== 'file-sdp') return;
    if ((signal.sdp.type === 'answer') !== this.options.isOwner) return;
    await pc.setRemoteDescription(signal.sdp);
    for (const candidate of this.early.splice(0)) await this.addCandidate(pc, candidate);
    if (!this.options.isOwner) await this.describe(await pc.createAnswer());
  }

  /** One unusable way to the other side does not matter while there are others. */
  private async addCandidate(pc: RTCPeerConnection, candidate: RTCIceCandidateInit): Promise<void> {
    await pc.addIceCandidate(candidate).catch((err: unknown) => {
      console.warn('File transfer: a candidate was not usable:', err);
    });
  }

  private fail(err: unknown): void {
    console.warn('File transfer: connection failed:', err);
    this.end();
  }

  private expectWithin(ms: number): void {
    if (this.isEnded) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(), ms);
  }
}
