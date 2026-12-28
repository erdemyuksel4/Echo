/** A conversation opens with at most this much history; older messages load on request. */
export const RECENT_HISTORY_MS = 2 * 24 * 60 * 60 * 1000;

export interface TimelineMessage {
  id: string;
  createdAt: number;
}

/** How many older messages each step further up adds; also the most the server sends at once. */
export const HISTORY_PAGE_SIZE = 100;

export function recentMessages<T extends TimelineMessage>(messages: T[], now: number): T[] {
  const oldest = now - RECENT_HISTORY_MS;
  return messages.filter((m) => m.createdAt >= oldest);
}

/** The recent messages and the newest `olderCount` of those before them. */
export function visibleHistory<T extends TimelineMessage>(
  messages: T[],
  now: number,
  olderCount: number,
): T[] {
  const recentCount = recentMessages(messages, now).length;
  return messages.slice(Math.max(0, messages.length - recentCount - olderCount));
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

/** Ids of channel messages carry their time, so this is the order they were stored in. */
export function byId(a: TimelineMessage, b: TimelineMessage): number {
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export function byTime(a: TimelineMessage, b: TimelineMessage): number {
  return a.createdAt - b.createdAt || byId(a, b);
}

export interface MergedHistory<T> {
  messages: T[];
  /** Whether the server has messages before the first one here; undefined when still unknown. */
  hasOlder?: boolean;
}

/**
 * Puts a page of history (oldest first) into the messages already here. A page is complete from
 * its first to its last message, so a message we have in between was deleted meanwhile.
 */
export function mergeHistory<T extends TimelineMessage>(
  known: T[],
  page: T[],
  hasMore: boolean,
  order: (a: T, b: T) => number,
): MergedHistory<T> {
  const first = page[0];
  const last = page.at(-1);
  if (!first || !last) return { messages: known, hasOlder: false };

  const before = known.filter((m) => order(m, first) < 0);
  const after = known.filter((m) => order(m, last) > 0);
  // The page starts after everything we had: what lies in between is unknown, and would look as
  // if nobody had written then. The older messages load again when scrolling up.
  const isGap = hasMore && !known.some((m) => m.id === first.id);
  const kept = isGap ? [] : before;
  const messages = [...kept, ...page, ...after];
  return kept.length === 0 ? { messages, hasOlder: hasMore } : { messages };
}
