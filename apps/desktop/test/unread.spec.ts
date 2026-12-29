import { expect, it, vi } from 'vitest';

vi.mock('../src/renderer/src/stores/useChatStore', () => ({ useChatStore: {} }));
vi.mock('../src/renderer/src/stores/useDmStore', () => ({ useDmStore: {} }));
import { totalUnread } from '../src/renderer/src/services/unread';

it('counts groups and direct messages together', () => {
  expect(totalUnread({ counts: { a: 2, b: 0 }, threads: [{ unreadCount: 3 }] })).toBe(5);
  expect(totalUnread({ counts: {}, threads: [] })).toBe(0);
});
