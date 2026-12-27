/** A conversation opens with at most this much history; older messages load on request. */
export const RECENT_HISTORY_MS = 2 * 24 * 60 * 60 * 1000;

export interface TimelineMessage {
  id: string;
  createdAt: number;
}

export function recentMessages<T extends TimelineMessage>(messages: T[], now: number): T[] {
  const oldest = now - RECENT_HISTORY_MS;
  return messages.filter((m) => m.createdAt >= oldest);
}

/**
 * Id of the first message to show under the "new messages" line, or null for no line.
 * `lastSeenAt` is when the newest message the user has seen was sent, by the server's clock.
 */
export function firstUnreadId<T extends TimelineMessage>(
  messages: T[],
  lastSeenAt: number | undefined,
  isOwn: (message: T) => boolean,
): string | null {
  // Without a record this conversation was never opened here, so nothing in it is "new"
  if (lastSeenAt === undefined) return null;
  const later = messages.filter((m) => m.createdAt > lastSeenAt);
  // Someone who already answered has seen what came before the answer
  const lastOwn = later.map(isOwn).lastIndexOf(true);
  return later[lastOwn + 1]?.id ?? null;
}
