import { SoundMessageSchema, type SoundMessage } from '@echo/shared';
import type { PeerSoundKind } from '../stores/usePeerSoundStore';

/**
 * Join and leave sounds and effects travel beside the voice of a person, not mixed into it, so
 * that every listener can turn them down without touching the voice.
 */

const CHANNEL_ID = 7;
const SAMPLE_RATE = 24_000;
const FRAME_SECONDS = 0.02;
const BITRATE = 64_000;
/** Sent this far ahead, so that a long effect does not take the bandwidth from the voice. */
const AHEAD_MS = 1500;
const START_DELAY_SECONDS = 0.15;
const MAX_SECONDS = 31;
const MAX_PACKET_BYTES = 4000;

export async function encodeSound(samples: Float32Array<ArrayBuffer>): Promise<ArrayBuffer[]> {
  const packets: ArrayBuffer[] = [];
  let failure: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const packet = new ArrayBuffer(chunk.byteLength);
      chunk.copyTo(packet);
      packets.push(packet);
    },
    error: (err) => (failure = err),
  });
  encoder.configure({
    codec: 'opus',
    sampleRate: SAMPLE_RATE,
    numberOfChannels: 1,
    bitrate: BITRATE,
  });
  const audio = new AudioData({
    format: 'f32-planar',
    sampleRate: SAMPLE_RATE,
    numberOfFrames: samples.length,
    numberOfChannels: 1,
    timestamp: 0,
    data: samples,
  });
  encoder.encode(audio);
  audio.close();
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  return packets;
}

/** Plays one sound while it arrives. */
class IncomingSound {
  private readonly sources = new Set<AudioBufferSourceNode>();
  private readonly decoder: AudioDecoder;
  private readonly startsAt: number;
  private nextAt: number;
  private packets = 0;

  constructor(
    readonly kind: PeerSoundKind,
    private readonly output: AudioNode,
  ) {
    this.startsAt = this.nextAt = output.context.currentTime + START_DELAY_SECONDS;
    this.decoder = new AudioDecoder({
      output: (audio) => this.play(audio),
      error: (err) => console.warn('A sound could not be played:', err),
    });
    this.decoder.configure({ codec: 'opus', sampleRate: SAMPLE_RATE, numberOfChannels: 1 });
  }

  add(data: ArrayBuffer): void {
    if (data.byteLength > MAX_PACKET_BYTES || this.decoder.state !== 'configured') return;
    if (this.packets >= MAX_SECONDS / FRAME_SECONDS) return;
    const timestamp = this.packets++ * FRAME_SECONDS * 1_000_000;
    this.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp, data }));
  }

  private play(audio: AudioData): void {
    const { numberOfFrames: length, sampleRate } = audio;
    const samples = new Float32Array(length);
    audio.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
    audio.close();
    const { context } = this.output;
    if (context.state === 'closed') return;
    const at = Math.max(this.nextAt, context.currentTime);
    if (at - this.startsAt > MAX_SECONDS) return;
    const buffer = new AudioBuffer({ length, sampleRate });
    buffer.copyToChannel(samples, 0);
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(this.output);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.start(at);
    this.nextAt = at + buffer.duration;
  }

  stop(): void {
    if (this.decoder.state !== 'closed') this.decoder.close();
    for (const source of this.sources) source.stop();
    this.sources.clear();
  }
}

/** The sounds between us and one person in the voice channel. */
export class PeerSounds {
  private readonly channel: RTCDataChannel;
  private incoming: IncomingSound | null = null;
  private sending = 0;

  /** `output` makes the place where a sound of that kind is heard, or null when nothing can be. */
  constructor(pc: RTCPeerConnection, output: (kind: PeerSoundKind) => AudioNode | null) {
    // Both sides open it by themselves. With an older version it never opens.
    this.channel = pc.createDataChannel('sounds', { negotiated: true, id: CHANNEL_ID });
    this.channel.binaryType = 'arraybuffer';
    this.channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (data instanceof ArrayBuffer) this.incoming?.add(data);
      else this.receive(String(data), output);
    };
  }

  /** False with an older version, which only hears what is mixed into the voice. */
  get isOpen(): boolean {
    return this.channel.readyState === 'open';
  }

  get playingKind(): PeerSoundKind | null {
    return this.incoming?.kind ?? null;
  }

  async send(sound: Promise<ArrayBuffer[]>, kind: PeerSoundKind): Promise<void> {
    const sending = ++this.sending;
    const packets = await sound;
    const startedAt = performance.now();
    const isCurrent = (): boolean => sending === this.sending && this.isOpen;
    if (!isCurrent()) return;
    this.channel.send(JSON.stringify({ type: 'start', kind }));
    for (const [index, packet] of packets.entries()) {
      while (index * FRAME_SECONDS * 1000 > performance.now() - startedAt + AHEAD_MS) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!isCurrent()) return;
      this.channel.send(packet);
    }
  }

  stopSending(): void {
    this.sending++;
    if (this.isOpen) this.channel.send(JSON.stringify({ type: 'stop' }));
  }

  /** The person is gone. What they said goodbye with may still finish. */
  close(): void {
    this.sending++;
    this.channel.onmessage = null;
    if (this.incoming?.kind === 'effects') this.incoming.stop();
  }

  private receive(data: string, output: (kind: PeerSoundKind) => AudioNode | null): void {
    let message: SoundMessage;
    try {
      message = SoundMessageSchema.parse(JSON.parse(data));
    } catch {
      return;
    }
    this.incoming?.stop();
    this.incoming = null;
    if (message.type === 'stop') return;
    const node = output(message.kind);
    if (node) this.incoming = new IncomingSound(message.kind, node);
  }
}
