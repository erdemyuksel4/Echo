import { useChatStore } from '../stores/useChatStore';

const STORAGE_KEY = 'echo_group_members';

/**
 * Members of every group we are in, as last seen. Only the open group is connected, so this is
 * what tells whose data may stay on this device.
 */
let members: Record<string, string[]> = load();

function load(): Record<string, string[]> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, string[]] =>
        Array.isArray(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

export const getGroupMembers = (): Record<string, string[]> => members;

export const sharesGroupWith = (userId: string): boolean =>
  Object.values(members).some((ids) => ids.includes(userId));

function refresh(): boolean {
  const { groups, groupSnapshots } = useChatStore.getState();
  const next: Record<string, string[]> = {};
  for (const { id } of groups) {
    const list = groupSnapshots[id]?.members.map((m) => m.userId) ?? members[id];
    if (list) next[id] = list;
  }
  const text = JSON.stringify(next);
  if (text === JSON.stringify(members)) return false;
  members = next;
  try {
    localStorage.setItem(STORAGE_KEY, text);
  } catch (err) {
    console.warn('Group members could not be kept:', err);
  }
  return true;
}

/** Calls back whenever somebody joined or left a group, or we did. */
export function watchGroupMembers(onChange: () => void): () => void {
  refresh();
  return useChatStore.subscribe((state, previous) => {
    const isSame =
      state.groups === previous.groups && state.groupSnapshots === previous.groupSnapshots;
    if (!isSame && refresh()) onChange();
  });
}
