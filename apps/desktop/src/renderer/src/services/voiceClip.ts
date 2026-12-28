import { toAudioBuffer } from './voiceSounds';

/** Time for the last part to travel before the connection may close. */
const TAIL_MS = 250;

/**
 * An outgoing track that carries a short sound together with the microphone. A muted microphone
 * track is silent here too, so the sound can be heard while speech stays private.
 */
export class VoiceClip {
  readonly track: MediaStreamTrack;
  /** Settles once the sound has been sent, or right away when it is closed early. */
  readonly finished: Promise<void>;
  private readonly context = new AudioContext({ sampleRate: 48_000 });
  private readonly source: AudioBufferSourceNode;
  private finish: () => void = () => undefined;

  constructor(samples: Float32Array<ArrayBuffer>, microphone: MediaStreamTrack | null) {
    const output = this.context.createMediaStreamDestination();
    this.source = new AudioBufferSourceNode(this.context, { buffer: toAudioBuffer(samples) });
    this.source.connect(output);
    if (microphone) {
      this.context.createMediaStreamSource(new MediaStream([microphone])).connect(output);
    }
    this.track = output.stream.getAudioTracks()[0]!;
    this.finished = new Promise((resolve) => {
      this.finish = resolve;
      this.source.onended = () => setTimeout(resolve, TAIL_MS);
      // A context that never starts must not hold the connection open.
      setTimeout(resolve, this.source.buffer!.duration * 1000 + 1500);
    });
  }

  start(): void {
    void this.context.resume();
    this.source.start();
  }

  close(): void {
    this.finish();
    this.track.stop();
    if (this.context.state !== 'closed') void this.context.close();
  }
}
