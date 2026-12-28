import { create } from 'zustand';

const STORAGE_KEY = 'echo_muted_conversations';

function load(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

interface MuteState {
  /** Ids of channels, groups and people whose messages arrive without sound or notification. */
  mutedIds: string[];
  toggleMuted: (id: string) => void;
}

export const useMuteStore = create<MuteState>((set, get) => ({
  mutedIds: load(),
  toggleMuted: (id) => {
    const { mutedIds } = get();
    const next = mutedIds.includes(id) ? mutedIds.filter((m) => m !== id) : [...mutedIds, id];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The choice then lasts until the app closes
    }
    set({ mutedIds: next });
  },
}));

export const isMuted = (...ids: string[]): boolean =>
  ids.some((id) => useMuteStore.getState().mutedIds.includes(id));
