import { create } from 'zustand';
import { PresenceModeSchema, type GroupMember, type PresenceMode } from '@echo/shared';

const STORAGE_KEY = 'echo_presence';

/** The state this person chose to show. */
export const usePresenceStore = create<{ mode: PresenceMode }>(() => ({
  mode: PresenceModeSchema.catch('online').parse(localStorage.getItem(STORAGE_KEY)),
}));

export function setOwnPresence(mode: PresenceMode): void {
  localStorage.setItem(STORAGE_KEY, mode);
  usePresenceStore.setState({ mode });
}

/** What the dot beside somebody shows; `invisible` also stands for people who are offline. */
export function shownPresence(
  member: GroupMember,
  isLocal: boolean,
  ownMode: PresenceMode,
): PresenceMode {
  if (isLocal) return ownMode;
  return member.status === 'online' ? (member.presence ?? 'online') : 'invisible';
}

export const PRESENCE_LOOKS: Record<PresenceMode, { label: string; dot: string; text: string }> = {
  online: { label: 'Çevrimiçi', dot: 'bg-emerald-500', text: 'text-emerald-400' },
  idle: { label: 'Uzakta', dot: 'bg-amber-400', text: 'text-amber-300' },
  busy: { label: 'Meşgul', dot: 'bg-rose-500', text: 'text-rose-400' },
  invisible: { label: 'Görünmez', dot: 'bg-fg-faint', text: 'text-fg-mute' },
};
