const STORAGE_KEY = 'echo_last_seen';

function load(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, number] =>
        Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

const seen = new Map(Object.entries(load()));

/** When the newest message seen in a channel or DM was sent. */
export function getLastSeen(conversationId: string): number | undefined {
  return seen.get(conversationId);
}

export function forgetSeen(conversationId: string): void {
  if (seen.delete(conversationId)) save();
}

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(seen)));
  } catch {
    // Only the "new messages" line after a restart depends on this
  }
}

export function markSeen(conversationId: string, createdAt: number): void {
  if ((seen.get(conversationId) ?? 0) >= createdAt) return;
  seen.set(conversationId, createdAt);
  save();
}
