/** Short interface sounds, generated so that no audio files have to be shipped. */
import { useSoundLevelStore, type SoundCategory } from '../stores/useSoundLevelStore';
import { findAlertSound, useAlertSoundStore, type Tone } from './alertSounds';
import { playLocally } from './voiceSounds';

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

export type SoundName = keyof typeof SOUNDS | 'alert';

const soundFor = (name: SoundName): Sound =>
  name === 'alert'
    ? { category: 'alerts', ...findAlertSound(useAlertSoundStore.getState().id) }
    : SOUNDS[name];

const VOLUME = 0.08;
/** The same sound is not repeated within this time, e.g. when several people join together. */
const REPEAT_GAP_MS = 500;
const ENABLED_KEY = 'echo_sound_enabled';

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
  private lastPlayed = new Map<SoundName, number>();

  isEnabled(): boolean {
    return this.isOn;
  }

  setEnabled(enabled: boolean): void {
    this.isOn = enabled;
    write(ENABLED_KEY, String(enabled));
  }

  /** A person's own join or leave sound, or one of our effects. */
  playVoiceSound(
    samples: Float32Array<ArrayBuffer>,
    kind: 'personal' | 'effects' = 'personal',
  ): void {
    const level = useSoundLevelStore.getState()[kind];
    if (this.isOn && level > 0) playLocally(samples, level);
  }

  /**
   * `as` plays it at the level of another kind, to try that level out. `factor` is on top of the
   * level.
   */
  play(name: SoundName, as?: SoundCategory, factor = 1): void {
    const { category, tones, volume = VOLUME, wave = 'sine' } = soundFor(name);
    const level = useSoundLevelStore.getState()[as ?? category] * factor;
    if (!this.isOn || level === 0) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < REPEAT_GAP_MS) return;
    this.lastPlayed.set(name, now);

    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      for (const tone of tones) this.playTone(this.ctx, tone, volume * level, wave);
    } catch (err) {
      console.warn('Could not play a sound:', err);
    }
  }

  /** Plays the chosen notification at once, however fast somebody tries them out. */
  previewAlert(): void {
    this.lastPlayed.delete('alert');
    this.play('alert');
  }

  private playTone(
    ctx: AudioContext,
    [frequency, start, length, slideTo]: Tone,
    volume: number,
    wave: OscillatorType,
  ): void {
    const begin = ctx.currentTime + start;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, begin);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, begin + length);
    gain.gain.setValueAtTime(0, begin);
    gain.gain.linearRampToValueAtTime(volume, begin + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, begin + length);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(begin);
    oscillator.stop(begin + length);
  }
}

export const soundService = new SoundService();
