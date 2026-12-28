/** A person's own join and leave sounds. They stay on this computer; others hear them by voice. */

export type VoiceSoundKind = 'join' | 'leave';

export const VOICE_SOUND_MAX_SECONDS = 3;
const SAMPLE_RATE = 24_000;
/** Loud files are turned down and quiet ones up, but not without a limit. */
const PEAK = 0.6;
const MAX_BOOST = 4;
const FADE_SECONDS = 0.01;
const STORAGE_KEYS: Record<VoiceSoundKind, string> = {
  join: 'echo_voice_sound_join',
  leave: 'echo_voice_sound_leave',
};

const cache = new Map<VoiceSoundKind, Float32Array<ArrayBuffer> | null>();

function encode(samples: Float32Array): string {
  const bytes = new Uint8Array(Int16Array.from(samples, (s) => Math.round(s * 32767)).buffer);
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

function decode(stored: string): Float32Array<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(stored), (char) => char.charCodeAt(0));
  return Float32Array.from(new Int16Array(bytes.buffer), (s) => s / 32767);
}

export function getVoiceSound(kind: VoiceSoundKind): Float32Array<ArrayBuffer> | null {
  const cached = cache.get(kind);
  if (cached !== undefined) return cached;
  let samples: Float32Array<ArrayBuffer> | null = null;
  try {
    const stored = localStorage.getItem(STORAGE_KEYS[kind]);
    if (stored) samples = decode(stored).slice(0, SAMPLE_RATE * VOICE_SOUND_MAX_SECONDS);
  } catch (err) {
    console.warn('Voice sound could not be read:', err);
  }
  cache.set(kind, samples);
  return samples;
}

/** Null brings the default sound back. */
export function setVoiceSound(
  kind: VoiceSoundKind,
  samples: Float32Array<ArrayBuffer> | null,
): void {
  if (samples) localStorage.setItem(STORAGE_KEYS[kind], encode(samples));
  else localStorage.removeItem(STORAGE_KEYS[kind]);
  cache.set(kind, samples);
}

export async function readAudioFile(file: Blob): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
}

/** Cuts the chosen part out of a file, mixed to one channel at an even loudness. */
export async function cutVoiceSound(
  audio: AudioBuffer,
  startSeconds: number,
  lengthSeconds: number,
): Promise<Float32Array<ArrayBuffer>> {
  const length = Math.min(
    lengthSeconds,
    VOICE_SOUND_MAX_SECONDS,
    Math.max(0.05, audio.duration - startSeconds),
  );
  const context = new OfflineAudioContext(1, Math.ceil(length * SAMPLE_RATE), SAMPLE_RATE);
  const source = new AudioBufferSourceNode(context, { buffer: audio });
  source.connect(context.destination);
  source.start(0, startSeconds, length);
  const samples = (await context.startRendering()).getChannelData(0);

  const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  const gain = peak > 0 ? Math.min(PEAK / peak, MAX_BOOST) : 1;
  const fade = FADE_SECONDS * SAMPLE_RATE;
  return samples.map(
    (s, i) => s * gain * Math.min(1, i / fade, (samples.length - 1 - i) / fade),
  ) as Float32Array<ArrayBuffer>;
}

export function toAudioBuffer(samples: Float32Array<ArrayBuffer>): AudioBuffer {
  const buffer = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE });
  buffer.copyToChannel(samples, 0);
  return buffer;
}

let playing: AudioContext | null = null;

/** Plays a sound on this computer only. */
export function playLocally(samples: Float32Array<ArrayBuffer>, volume = 0.5): void {
  void playing?.close();
  const context = new AudioContext();
  playing = context;
  const source = new AudioBufferSourceNode(context, { buffer: toAudioBuffer(samples) });
  source.connect(new GainNode(context, { gain: volume })).connect(context.destination);
  source.onended = () => {
    if (playing === context) playing = null;
    if (context.state !== 'closed') void context.close();
  };
  source.start();
}
