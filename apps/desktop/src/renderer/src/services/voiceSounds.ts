/** A person's own join and leave sounds. They stay on this computer; others hear them by voice. */

export type VoiceSoundKind = 'join' | 'leave';

export const VOICE_SOUND_MAX_SECONDS = 3;
const SAMPLE_RATE = 24_000;
/** Leaves room so that a sound never distorts. */
const PEAK = 0.6;
const MAX_BOOST = 4;
const FADE_SECONDS = 0.01;
const STORAGE_KEYS: Record<VoiceSoundKind, string> = {
  join: 'echo_voice_sound_join',
  leave: 'echo_voice_sound_leave',
};
const LEVEL_KEYS: Record<VoiceSoundKind, string> = {
  join: 'echo_voice_sound_join_level',
  leave: 'echo_voice_sound_leave_level',
};

/** 1 is as loud as somebody talking. The person who picks a sound decides for everybody. */
export const VOICE_SOUND_MAX_LEVEL = 1.5;
/** Average level of speech as it arrives from a microphone. */
const SPEECH_RMS = 0.1;
const LOUDNESS_WINDOW_SECONDS = 0.2;

/** Average level of the loudest moment, which is what hurts; peaks say little about it. */
function loudness(samples: Float32Array): number {
  const size = Math.min(samples.length, LOUDNESS_WINDOW_SECONDS * SAMPLE_RATE);
  let sum = 0;
  let max = 0;
  samples.forEach((s, i) => {
    sum += s * s;
    if (i >= size) sum -= samples[i - size]! ** 2;
    max = Math.max(max, sum);
  });
  return Math.sqrt(max / Math.max(1, size));
}

export function atVoiceLevel(
  samples: Float32Array<ArrayBuffer>,
  level: number,
): Float32Array<ArrayBuffer> {
  const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  if (peak === 0) return samples;
  const gain = Math.min((SPEECH_RMS * level) / loudness(samples), PEAK / peak);
  return samples.map((s) => s * gain);
}

export function getVoiceSoundLevel(kind: VoiceSoundKind): number {
  try {
    const level = Number(localStorage.getItem(LEVEL_KEYS[kind]) ?? 1);
    return level >= 0 && level <= VOICE_SOUND_MAX_LEVEL ? level : 1;
  } catch {
    return 1;
  }
}

export function setVoiceSoundLevel(kind: VoiceSoundKind, level: number): void {
  localStorage.setItem(LEVEL_KEYS[kind], String(level));
  cache.delete(kind);
}

const cache = new Map<VoiceSoundKind, Float32Array<ArrayBuffer> | null>();

function encode(samples: Float32Array): string {
  const bytes = new Uint8Array(Int16Array.from(samples, (s) => Math.round(s * 32767)).buffer);
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

function decode(stored: string): Float32Array<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(stored), (char) => char.charCodeAt(0));
  return Float32Array.from(new Int16Array(bytes.buffer), (s) => s / 32767);
}

/** The chosen sound at the chosen level, as everybody hears it. */
export function getVoiceSound(kind: VoiceSoundKind): Float32Array<ArrayBuffer> | null {
  const cached = cache.get(kind);
  if (cached !== undefined) return cached;
  let samples: Float32Array<ArrayBuffer> | null = null;
  try {
    const stored = localStorage.getItem(STORAGE_KEYS[kind]);
    if (stored) {
      const all = decode(stored).slice(0, SAMPLE_RATE * VOICE_SOUND_MAX_SECONDS);
      samples = atVoiceLevel(all, getVoiceSoundLevel(kind));
    }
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
  cache.delete(kind);
}

export async function readAudioFile(file: Blob): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
}

/** Cuts the chosen part out of a file, mixed to one channel at an even loudness. */
export async function cutVoiceSound(
  audio: AudioBuffer,
  startSeconds: number,
  lengthSeconds: number,
  maxSeconds = VOICE_SOUND_MAX_SECONDS,
): Promise<Float32Array<ArrayBuffer>> {
  const length = Math.min(lengthSeconds, maxSeconds, Math.max(0.05, audio.duration - startSeconds));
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

/** Plays a sound on this computer only, by default as loud as the others hear it. */
export function playLocally(samples: Float32Array<ArrayBuffer>, volume = 1): void {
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

export function stopLocally(): void {
  void playing?.close();
  playing = null;
}
