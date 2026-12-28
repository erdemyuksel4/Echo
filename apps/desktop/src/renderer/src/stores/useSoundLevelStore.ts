import { create } from 'zustand';

/** Every kind of sound that Echo makes itself, each with its own loudness. */
export const SOUND_CATEGORIES = [
  { id: 'alerts', label: 'Mesaj bildirimi' },
  { id: 'messages', label: 'Açık sohbette mesaj' },
  { id: 'voice', label: 'Odaya giriş ve çıkış' },
  { id: 'personal', label: 'Kişisel giriş ve çıkış' },
  { id: 'effects', label: 'Kendi efektlerin (sana)' },
  { id: 'streams', label: 'Yayın ve kamera' },
  { id: 'music', label: 'Müzik botu geldi, gitti' },
  { id: 'ownMic', label: 'Kendi mikrofonun' },
] as const;

export type SoundCategory = (typeof SOUND_CATEGORIES)[number]['id'];

/** 0 is off and 2 is twice as loud, remembered on this device. */
export type SoundLevels = Record<SoundCategory, number>;

const STORAGE_KEY = 'echo_sound_levels';
const MAX_LEVEL = 2;
/** Until 0.1.83 there were two levels, and a list of the kinds that were switched off. */
const OLD_DISABLED_KEY = 'echo_sound_disabled_categories';
const OLD_LEVEL: Record<SoundCategory, 'notifications' | 'joinLeave'> = {
  alerts: 'notifications',
  messages: 'notifications',
  voice: 'joinLeave',
  personal: 'joinLeave',
  effects: 'notifications',
  streams: 'notifications',
  music: 'notifications',
  ownMic: 'notifications',
};

const toLevel = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_LEVEL, Math.max(0, value)) : 1;

export function readSoundLevels(stored: string | null, oldDisabled: string | null): SoundLevels {
  let saved: Record<string, unknown> = {};
  try {
    saved = (JSON.parse(stored ?? '{}') ?? {}) as Record<string, unknown>;
  } catch {
    // Unreadable levels are replaced by the normal ones
  }
  const disabled = new Set((oldDisabled ?? '').split(','));
  const level = (id: SoundCategory): number => {
    if (id in saved) return toLevel(saved[id]);
    if (disabled.has(id === 'alerts' ? 'messages' : id)) return 0;
    return toLevel(saved[OLD_LEVEL[id]]);
  };
  return Object.fromEntries(SOUND_CATEGORIES.map(({ id }) => [id, level(id)])) as SoundLevels;
}

function load(): SoundLevels {
  try {
    return readSoundLevels(
      localStorage.getItem(STORAGE_KEY),
      localStorage.getItem(OLD_DISABLED_KEY),
    );
  } catch {
    return readSoundLevels(null, null);
  }
}

export const useSoundLevelStore = create<SoundLevels>(load);

export function setSoundLevel(kind: SoundCategory, level: number): void {
  useSoundLevelStore.setState({ [kind]: toLevel(level) });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useSoundLevelStore.getState()));
  } catch {
    // The level then lasts until the app closes
  }
}
