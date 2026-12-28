import { expect, it } from 'vitest';
import { messageJoins } from '../src/renderer/src/services/messageGroups';

const START = new Date(2026, 5, 1, 12, 0).getTime();
const message = (id: string, minutes: number, extra = {}) => ({
  id,
  authorId: 'a',
  createdAt: START + minutes * 60_000,
  ...extra,
});
const joined = (messages: ReturnType<typeof message>[], breakBeforeId?: string): string =>
  messages
    .map((_, i) => (messageJoins(messages, i, breakBeforeId).toPrevious ? '+' : '|'))
    .join('');

it('joins what one person writes in a row', () => {
  expect(joined([message('1', 0), message('2', 1), message('3', 5)])).toBe('|++');
  expect(messageJoins([message('1', 0), message('2', 1)], 0)).toEqual({
    toPrevious: false,
    toNext: true,
  });
});

it('starts again after a pause, another person, a reply, a deleted message or a line', () => {
  expect(joined([message('1', 0), message('2', 5)])).toBe('||');
  expect(joined([message('1', 0), message('2', 1, { authorId: 'b' }), message('3', 2)])).toBe(
    '|||',
  );
  expect(joined([message('1', 0), message('2', 1, { replyTo: '1' }), message('3', 2)])).toBe('||+');
  expect(joined([message('1', 0), message('2', 1, { deleted: true }), message('3', 2)])).toBe(
    '|||',
  );
  expect(joined([message('1', 0), message('2', 1)], '2')).toBe('||');
});

it('never joins notes from Echo itself or messages of two days', () => {
  const system = { authorId: 'system' };
  expect(joined([message('1', 0, system), message('2', 1, system)])).toBe('||');
  expect(joined([message('1', 719), message('2', 721)])).toBe('||');
});

it('joins direct messages by their sender', () => {
  const direct = [
    { id: '1', fromUserId: 'a', createdAt: START },
    { id: '2', fromUserId: 'b', createdAt: START + 1 },
    { id: '3', fromUserId: 'b', createdAt: START + 2 },
  ];
  expect(direct.map((_, i) => messageJoins(direct, i).toPrevious)).toEqual([false, false, true]);
});
