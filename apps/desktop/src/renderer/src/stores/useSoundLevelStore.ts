import { create } from 'zustand';

/** Loudness of the app's own sounds, 0 to 2, remembered on this device. */
export interface SoundLevels {
  notifications: number;
  /** Join and leave sounds, both the default ones and those of other people. */
  joinLeave: number;
}

const STORAGE_KEY = 'echo_sound_levels';
const MAX_LEVEL = 2;

const toLevel = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_LEVEL, Math.max(0, value)) : 1;

function load(): SoundLevels {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const levels = (stored ?? {}) as Partial<Record<keyof SoundLevels, unknown>>;
    return {
      notifications: toLevel(levels.notifications),
      joinLeave: toLevel(levels.joinLeave),
    };
  } catch {
    return { notifications: 1, joinLeave: 1 };
  }
}

export const useSoundLevelStore = create<SoundLevels>(load);

export function setSoundLevel(kind: keyof SoundLevels, level: number): void {
  useSoundLevelStore.setState({ [kind]: toLevel(level) });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useSoundLevelStore.getState()));
  } catch {
    // The level then lasts until the app closes
  }
}
