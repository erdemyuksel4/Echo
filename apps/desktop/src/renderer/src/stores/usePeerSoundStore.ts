import { create } from 'zustand';

/** What somebody sends besides their voice: their join and leave sounds, and their effects. */
export type PeerSoundKind = 'personal' | 'effects';
type PeerSoundLevels = Record<string, Partial<Record<PeerSoundKind, number>>>;

const STORAGE_KEY = 'echo_peer_sound_levels';
const MAX_LEVEL = 2;

export function readPeerSoundLevels(stored: string | null): PeerSoundLevels {
  try {
    const saved: unknown = JSON.parse(stored ?? '{}');
    return saved !== null && typeof saved === 'object' ? (saved as PeerSoundLevels) : {};
  } catch {
    return {};
  }
}

function load(): PeerSoundLevels {
  try {
    return readPeerSoundLevels(localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

/** How loud one person's sounds are here, on top of the level that counts for everybody. */
export const usePeerSoundStore = create<{ levels: PeerSoundLevels }>(() => ({ levels: load() }));

export function getPeerSoundLevel(userId: string, kind: PeerSoundKind): number {
  const level = usePeerSoundStore.getState().levels[userId]?.[kind];
  return typeof level === 'number' && level >= 0 ? Math.min(MAX_LEVEL, level) : 1;
}

export function setPeerSoundLevel(userId: string, kind: PeerSoundKind, level: number): void {
  const { levels } = usePeerSoundStore.getState();
  const next = { ...levels, [userId]: { ...levels[userId], [kind]: level } };
  usePeerSoundStore.setState({ levels: next });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The level then lasts until the app closes
  }
}
