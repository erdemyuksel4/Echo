import { describe, it, expect } from 'vitest';
import { RECENT_HISTORY_MS, firstUnreadId, recentMessages, visibleHistory } from '../conversation';

const message = (createdAt: number, author = 'friend') => ({
  id: `m${createdAt}`,
  createdAt,
  author,
});
const isOwn = (m: { author: string }) => m.author === 'me';

describe('recentMessages', () => {
  it('keeps the last two days only', () => {
    const now = RECENT_HISTORY_MS * 3;
    const edge = now - RECENT_HISTORY_MS;
    const kept = recentMessages([message(edge - 1), message(edge), message(now)], now);
    expect(kept.map((m) => m.createdAt)).toEqual([edge, now]);
  });
});

describe('firstUnreadId', () => {
  const list = [message(1), message(2), message(3)];

  it('points at the first message after the last seen one', () => {
    expect(firstUnreadId(list, 1, isOwn)).toBe('m2');
  });
  it('shows no line when everything was seen or nothing was recorded', () => {
    expect(firstUnreadId(list, 3, isOwn)).toBeNull();
    expect(firstUnreadId(list, undefined, isOwn)).toBeNull();
    expect(firstUnreadId([], 1, isOwn)).toBeNull();
  });
  it('starts after your own latest message', () => {
    expect(firstUnreadId([message(2), message(3, 'me'), message(4)], 1, isOwn)).toBe('m4');
    expect(firstUnreadId([message(2), message(3, 'me')], 1, isOwn)).toBeNull();
  });
});

describe('visibleHistory', () => {
  it('opens with two days and adds older messages in steps', () => {
    const day = RECENT_HISTORY_MS / 2;
    const now = 100 * day;
    const messages = Array.from({ length: 300 }, (_, i) => ({
      id: String(i),
      createdAt: i < 250 ? now - 5 * day + i : now - day + i,
    }));
    const shown = (olderCount: number): number => visibleHistory(messages, now, olderCount).length;
    expect([0, 100, 200, 300].map(shown)).toEqual([50, 150, 250, 300]);
    expect(visibleHistory(messages, now, 100)[0]?.id).toBe('150');
  });
});
