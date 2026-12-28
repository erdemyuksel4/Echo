import { create } from 'zustand';

/** Frequency (Hz), start and length (seconds), and the frequency it slides to. */
export type Tone = [frequency: number, start: number, length: number, slideTo?: number];

interface AlertSound {
  id: string;
  label: string;
  wave: OscillatorType;
  /** Chosen so that all of them are equally loud to the ear; the sum must stay below 0.5. */
  volume: number;
  tones: Tone[];
}

/** For messages nobody is looking at: each has to get through the noise of a game. */
export const ALERT_SOUNDS: readonly [AlertSound, ...AlertSound[]] = [
  {
    id: 'classic',
    label: 'Klasik',
    wave: 'triangle',
    volume: 0.35,
    tones: [
      [784, 0, 0.14],
      [1175, 0.09, 0.2],
      [1175, 0.25, 0.25],
    ],
  },
  {
    id: 'marimba',
    label: 'Marimba',
    wave: 'sine',
    volume: 0.23,
    tones: [
      [659, 0, 0.16],
      [2637, 0, 0.05],
      [880, 0.11, 0.16],
      [3520, 0.11, 0.05],
      [1319, 0.22, 0.35],
      [5276, 0.22, 0.05],
    ],
  },
  {
    id: 'glass',
    label: 'Cam',
    wave: 'sine',
    volume: 0.15,
    tones: [
      [1568, 0, 0.5],
      [2093, 0.07, 0.55],
      [3136, 0.14, 0.45],
    ],
  },
  {
    id: 'drop',
    label: 'Damla',
    wave: 'sine',
    volume: 0.45,
    tones: [
      [500, 0, 0.12, 1500],
      [700, 0.16, 0.16, 2100],
    ],
  },
  {
    id: 'retro',
    label: 'Retro oyun',
    wave: 'square',
    volume: 0.21,
    tones: [
      [660, 0, 0.08],
      [880, 0.08, 0.08],
      [1320, 0.16, 0.2],
    ],
  },
  {
    id: 'radio',
    label: 'Telsiz',
    wave: 'triangle',
    volume: 0.38,
    tones: [
      [1480, 0, 0.07],
      [1480, 0.11, 0.07],
      [1976, 0.22, 0.16],
    ],
  },
  {
    id: 'deep',
    label: 'Derin',
    wave: 'triangle',
    volume: 0.4,
    tones: [
      [330, 0, 0.2],
      [440, 0.13, 0.2],
      [660, 0.26, 0.4],
    ],
  },
];

const STORAGE_KEY = 'echo_alert_sound';

function load(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? ALERT_SOUNDS[0].id;
  } catch {
    return ALERT_SOUNDS[0].id;
  }
}

export const useAlertSoundStore = create<{ id: string }>(() => ({ id: load() }));

export const findAlertSound = (id: string): AlertSound =>
  ALERT_SOUNDS.find((sound) => sound.id === id) ?? ALERT_SOUNDS[0];

export function chooseAlertSound(id: string): void {
  useAlertSoundStore.setState({ id });
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // The choice then lasts until the app closes
  }
}
