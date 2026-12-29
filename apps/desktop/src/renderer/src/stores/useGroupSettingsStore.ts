import { create } from 'zustand';
import { DEFAULT_GROUP_SETTINGS, type Ban, type GroupSettings, type Silences } from '@echo/shared';

interface State {
  settings: Record<string, GroupSettings>;
  silences: Record<string, Silences>;
  /** Only known to people who may ban, after they asked. */
  bans: Record<string, Ban[]>;
  /** Signature of the picture that the server let somebody set. */
  photoSigs: Record<string, string | undefined>;
}

/** Settings and restrictions of every group, by group id. */
export const useGroupSettingsStore = create<State>(() => ({
  settings: {},
  silences: {},
  bans: {},
  photoSigs: {},
}));

export function setGroupState<K extends keyof State>(
  part: K,
  groupId: string,
  value: State[K][string],
): void {
  useGroupSettingsStore.setState((state) => ({
    ...state,
    [part]: { ...state[part], [groupId]: value },
  }));
}

export const useGroupSettings = (groupId: string | null): GroupSettings =>
  useGroupSettingsStore((s) => s.settings[groupId ?? '']) ?? DEFAULT_GROUP_SETTINGS;
