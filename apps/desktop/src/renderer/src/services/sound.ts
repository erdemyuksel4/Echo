/** Short interface sounds, generated so that no audio files have to be shipped. */
import { useSoundLevelStore } from '../stores/useSoundLevelStore';
import { playLocally } from './voiceSounds';

export type SoundCategory = 'messages' | 'voice' | 'streams' | 'music' | 'ownMic';

export const SOUND_CATEGORIES: { id: SoundCategory; label: string }[] = [
  { id: 'messages', label: 'Yeni mesaj' },
  { id: 'voice', label: 'Odaya giriş ve çıkış' },
  { id: 'streams', label: 'Yayın ve kamera' },
  { id: 'music', label: 'Müzik botu' },
  { id: 'ownMic', label: 'Kendi mikrofonun' },
];

/** Frequency (Hz), start and length (seconds). */
type Tone = [frequency: number, start: number, length: number];

interface Sound {
  category: SoundCategory;
  tones: Tone[];
  /** Peak at 100%, up to 0.5 because the level goes to 200%. */
  volume?: number;
  /** A triangle has overtones, so it is easier to hear than a sine of the same height. */
  wave?: OscillatorType;
}

const SOUNDS = {
  message: {
    category: 'messages',
    tones: [
      [587, 0, 0.15],
      [880, 0.08, 0.27],
    ],
  },
  /** For messages nobody is looking at: has to get through the noise of a game. */
  alert: {
    category: 'messages',
    volume: 0.35,
    wave: 'triangle',
    tones: [
      [784, 0, 0.14],
      [1175, 0.09, 0.2],
      [1175, 0.25, 0.25],
    ],
  },
  join: {
    category: 'voice',
    tones: [
      [523, 0, 0.12],
      [784, 0.09, 0.22],
    ],
  },
  leave: {
    category: 'voice',
    tones: [
      [659, 0, 0.12],
      [440, 0.09, 0.24],
    ],
  },
  streamStart: {
    category: 'streams',
    tones: [
      [440, 0, 0.1],
      [554, 0.08, 0.1],
      [740, 0.16, 0.26],
    ],
  },
  streamStop: {
    category: 'streams',
    tones: [
      [740, 0, 0.1],
      [554, 0.08, 0.1],
      [415, 0.16, 0.24],
    ],
  },
  cameraOn: {
    category: 'streams',
    tones: [
      [988, 0, 0.08],
      [1175, 0.06, 0.14],
    ],
  },
  botJoin: {
    category: 'music',
    tones: [
      [392, 0, 0.1],
      [523, 0.08, 0.1],
      [659, 0.16, 0.1],
      [784, 0.24, 0.26],
    ],
  },
  botLeave: {
    category: 'music',
    tones: [
      [784, 0, 0.1],
      [587, 0.08, 0.1],
      [392, 0.16, 0.26],
    ],
  },
  mute: {
    category: 'ownMic',
    tones: [
      [494, 0, 0.07],
      [370, 0.05, 0.1],
    ],
  },
  unmute: {
    category: 'ownMic',
    tones: [
      [370, 0, 0.07],
      [494, 0.05, 0.1],
    ],
  },
} satisfies Record<string, Sound>;

export type SoundName = keyof typeof SOUNDS;

const VOLUME = 0.08;
const OWN_SOUND_VOLUME = 0.5;
/** The same sound is not repeated within this time, e.g. when several people join together. */
const REPEAT_GAP_MS = 500;
const ENABLED_KEY = 'echo_sound_enabled';
const DISABLED_CATEGORIES_KEY = 'echo_sound_disabled_categories';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The setting then lasts until the app closes
  }
}

class SoundService {
  private ctx: AudioContext | null = null;
  private isOn = read(ENABLED_KEY) !== 'false';
  private disabled = new Set((read(DISABLED_CATEGORIES_KEY) ?? '').split(','));
  private lastPlayed = new Map<SoundName, number>();

  isEnabled(): boolean {
    return this.isOn;
  }

  setEnabled(enabled: boolean): void {
    this.isOn = enabled;
    write(ENABLED_KEY, String(enabled));
  }

  isCategoryEnabled(category: SoundCategory): boolean {
    return !this.disabled.has(category);
  }

  /** A person's own join or leave sound, under the same switch as the default ones. */
  playVoiceSound(samples: Float32Array<ArrayBuffer>): void {
    if (!this.isOn || !this.isCategoryEnabled('voice')) return;
    playLocally(samples, OWN_SOUND_VOLUME * useSoundLevelStore.getState().joinLeave);
  }

  setCategoryEnabled(category: SoundCategory, enabled: boolean): void {
    if (enabled) this.disabled.delete(category);
    else this.disabled.add(category);
    write(DISABLED_CATEGORIES_KEY, [...this.disabled].filter(Boolean).join(','));
  }

  play(name: SoundName): void {
    const { category, tones, volume = VOLUME, wave = 'sine' }: Sound = SOUNDS[name];
    if (!this.isOn || !this.isCategoryEnabled(category)) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < REPEAT_GAP_MS) return;
    this.lastPlayed.set(name, now);
    const levels = useSoundLevelStore.getState();
    const level = category === 'voice' ? levels.joinLeave : levels.notifications;
    if (level === 0) return;

    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      for (const tone of tones) this.playTone(this.ctx, tone, volume * level, wave);
    } catch (err) {
      console.warn('Could not play a sound:', err);
    }
  }

  private playTone(
    ctx: AudioContext,
    [frequency, start, length]: Tone,
    volume: number,
    wave: OscillatorType,
  ): void {
    const begin = ctx.currentTime + start;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, begin);
    gain.gain.linearRampToValueAtTime(volume, begin + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, begin + length);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(begin);
    oscillator.stop(begin + length);
  }
}

export const soundService = new SoundService();
