import { beforeEach, expect, it } from 'vitest';
import type { PollDraft } from '@echo/shared';
import type { Sql } from '../src/durable/sql';
import { MessageStore } from '../src/durable/messageStore';
import { MESSAGES, testSql } from './sqlite';

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60_000;
const draft: PollDraft = {
  question: 'Hangi oyun?',
  answers: ['CS', 'Valo', 'LoL'],
  hours: 1,
  isMultiple: false,
};

let sql: Sql;
let store: MessageStore;
const add = (id: string, poll: PollDraft = draft) =>
  store.add({
    id,
    channelId: 'c1',
    authorId: 'ada',
    authorName: 'Ada',
    content: 'x',
    attachments: [],
    replyTo: null,
    threadId: null,
    createdAt: NOW,
    poll,
  });
const votes = (id: string) =>
  store.history('c1', undefined, 50).messages.find((m) => m.id === id)?.poll?.votes;

beforeEach(() => {
  sql = testSql(MESSAGES);
  store = new MessageStore(sql);
  store.prepare();
});

it('keeps the poll with its message', () => {
  const sent = add('m1');
  expect(sent.poll).toEqual({
    question: 'Hangi oyun?',
    answers: ['CS', 'Valo', 'LoL'],
    isMultiple: false,
    endsAt: NOW + HOUR,
    votes: [[], [], []],
  });
  expect(store.history('c1', undefined, 50).messages[0]?.poll).toEqual(sent.poll);
});

it('counts one vote per person, which can change and be taken back', () => {
  add('m1');
  add('m2');
  expect(store.polls.vote('m1', 'ada', [0], NOW)).toBe(true);
  store.polls.vote('m1', 'bob', [0], NOW);
  store.polls.vote('m1', 'ada', [2], NOW);
  expect(votes('m1')).toEqual([['bob'], [], ['ada']]);
  store.polls.vote('m1', 'bob', [], NOW);
  expect(votes('m1')).toEqual([[], [], ['ada']]);
  expect(votes('m2')).toEqual([[], [], []]);
});

it('refuses answers that do not fit and votes after the end', () => {
  add('m1');
  expect(store.polls.vote('m1', 'ada', [0, 1], NOW)).toBe(false);
  expect(store.polls.vote('m1', 'ada', [3], NOW)).toBe(false);
  expect(store.polls.vote('none', 'ada', [0], NOW)).toBe(false);
  expect(store.polls.vote('m1', 'ada', [0], NOW + HOUR)).toBe(false);
  add('m2', { ...draft, isMultiple: true });
  expect(store.polls.vote('m2', 'ada', [0, 1], NOW)).toBe(true);
  expect(store.polls.vote('m2', 'ada', [1, 1], NOW)).toBe(false);
  store.polls.end('m2', NOW + 1);
  expect(store.polls.vote('m2', 'bob', [0], NOW + 1)).toBe(false);
  store.polls.end('m1', NOW + 5 * HOUR);
  expect(store.polls.of(['m1']).m1?.endsAt).toBe(NOW + HOUR);
});

it('disappears with its message', () => {
  add('m1');
  add('m2');
  store.polls.vote('m1', 'ada', [0], NOW);
  store.polls.vote('m2', 'ada', [0], NOW);
  store.erase(store.find('m1', 'c1')!);
  [...sql.exec(`DELETE FROM messages WHERE id = 'm2'`)];
  store.polls.eraseOrphans();
  expect([...sql.exec(`SELECT message_id FROM polls`)]).toEqual([]);
  expect([...sql.exec(`SELECT message_id FROM poll_votes`)]).toEqual([]);
});

it('lists running polls until they end or are deleted', () => {
  add('m1');
  add('m2', { ...draft, hours: 4 });
  const running = (now: number) => store.polls.running(now).map((p) => p.messageId);
  expect(running(NOW)).toEqual(['m2', 'm1']);
  expect(running(NOW + HOUR)).toEqual(['m2']);
  expect(store.polls.running(NOW)[1]).toMatchObject({ channelId: 'c1', authorId: 'ada' });
  store.polls.end('m2', NOW);
  expect(running(NOW)).toEqual(['m1']);
  store.erase(store.find('m1', 'c1')!);
  expect(running(NOW)).toEqual([]);
});
