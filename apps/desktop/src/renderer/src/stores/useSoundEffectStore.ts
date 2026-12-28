import { create } from 'zustand';

export interface SoundEffect {
  id: string;
  name: string;
  addedAt: number;
}

interface SoundEffectState {
  /** Null until they have been read from this computer. */
  effects: SoundEffect[] | null;
  playingId: string | null;
}

export const useSoundEffectStore = create<SoundEffectState>(() => ({
  effects: null,
  playingId: null,
}));
