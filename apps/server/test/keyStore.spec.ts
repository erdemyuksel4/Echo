import { beforeEach, describe, expect, it } from 'vitest';
import { KeyStore } from '../src/durable/keyStore';
import type { Sql } from '../src/durable/sql';
import { testSql } from './sqlite';

const NOW = 1_800_000_000_000;
const who = (userId: string) => ({ userId, pubkey: `pub-${userId}` });
const packetsFor = (...userIds: string[]) => userIds.map((userId) => ({ userId, packet: 'p' }));

let sql: Sql;
let store: KeyStore;
const join = (userId: string) =>
  sql.exec(`INSERT INTO members (user_id, pubkey) VALUES (?, ?)`, userId, `pub-${userId}`);
const leave = (userId: string) => {
  sql.exec(`DELETE FROM members WHERE user_id = ?`, userId);
  store.memberLeft(userId);
};
const keyIds = (userId: string) => store.stateFor(userId).keys.map((k) => k.keyId);

beforeEach(() => {
  sql = testSql(
    `CREATE TABLE members (user_id TEXT PRIMARY KEY, pubkey TEXT, banned INTEGER DEFAULT 0);`,
  );
  store = new KeyStore(sql);
  store.prepare();
  for (const userId of ['ada', 'bob']) join(userId);
});

const publish = (author: string, epoch: number, keyId: string, ...to: string[]) =>
  store.publish(who(author), { epoch, keyId, packets: packetsFor(...to) }, NOW);

describe('a new key', () => {
  it('is asked for while there is none, and goes to every member', () => {
    expect(store.stateFor('ada')).toMatchObject({
      epoch: 0,
      isStale: true,
      holders: [who('ada'), who('bob')],
    });
    expect(publish('ada', 1, 'k1', 'ada', 'bob', 'stranger')).toBe(true);
    const state = store.stateFor('bob');
    expect(state).toMatchObject({ epoch: 1, isStale: false, holders: [], missing: [] });
    expect(state.keys).toEqual([{ keyId: 'k1', epoch: 1, fromPubkey: 'pub-ada', packet: 'p' }]);
    expect(keyIds('stranger')).toEqual([]);
  });

  it('is refused when it comes second, skips a number or is not needed', () => {
    expect(publish('ada', 2, 'k1', 'ada')).toBe(false);
    expect(publish('ada', 1, 'k1', 'bob')).toBe(false);
    publish('ada', 1, 'k1', 'ada', 'bob');
    expect(publish('bob', 1, 'k2', 'ada', 'bob')).toBe(false);
    expect(publish('bob', 2, 'k2', 'ada', 'bob')).toBe(false);
  });

  it('is needed after somebody left, who gets neither it nor the old one', () => {
    publish('ada', 1, 'k1', 'ada', 'bob');
    leave('bob');
    expect(store.stateFor('ada')).toMatchObject({ epoch: 1, isStale: true });
    expect(keyIds('bob')).toEqual([]);
    expect(publish('ada', 2, 'k1', 'ada')).toBe(false);
    expect(publish('ada', 2, 'k2', 'ada', 'bob')).toBe(true);
    expect(keyIds('bob')).toEqual([]);
    expect(keyIds('ada')).toEqual(['k2', 'k1']);
  });
});

it('a member nobody has given the key to may ask for a new one, others may not', () => {
  expect(store.replaceFor('ada')).toBe(false);
  publish('ada', 1, 'k1', 'ada', 'bob');
  join('cem');
  expect(store.replaceFor('ada')).toBe(false);
  expect(store.replaceFor('cem')).toBe(true);
  expect(store.stateFor('cem')).toMatchObject({ epoch: 1, isStale: true });
  expect(publish('cem', 2, 'k2', 'ada', 'bob', 'cem')).toBe(true);
  expect(store.replaceFor('cem')).toBe(false);
  expect(keyIds('ada')).toEqual(['k2', 'k1']);
});

describe('sharing', () => {
  const share = (author: string, keyId: string, userId: string, packet = 's') =>
    store.share(who(author), { packets: [{ keyId, userId, packet }] });

  it('gives a new member the earlier keys, once', () => {
    publish('ada', 1, 'k1', 'ada', 'bob');
    join('can');
    expect(store.stateFor('ada').missing).toEqual([{ keyId: 'k1', epoch: 1, ...who('can') }]);
    expect(store.stateFor('can').missing).toEqual([]);
    expect(share('ada', 'k1', 'can')).toEqual(['can']);
    expect(share('bob', 'k1', 'can', 'other')).toEqual([]);
    expect(store.stateFor('can').keys[0]).toMatchObject({ fromPubkey: 'pub-ada', packet: 's' });
  });

  it('is only possible with a key one has, and to members', () => {
    publish('ada', 1, 'k1', 'ada');
    expect(share('bob', 'k1', 'bob')).toEqual([]);
    expect(share('ada', 'k1', 'stranger')).toEqual([]);
    expect(share('ada', 'unknown', 'bob')).toEqual([]);
  });

  it('starts again for a packet that could not be opened', () => {
    publish('ada', 1, 'k1', 'ada', 'bob');
    store.forgetBroken('bob', ['k1']);
    expect(store.stateFor('ada').missing).toHaveLength(1);
    expect(share('ada', 'k1', 'bob')).toEqual(['bob']);
  });
});

it('forgets a key only when its last messages are gone', () => {
  publish('ada', 1, 'k1', 'ada');
  store.memberLeft('bob');
  store.publish(who('ada'), { epoch: 2, keyId: 'k2', packets: packetsFor('ada') }, NOW + 10);
  store.removeUnused(NOW + 10);
  expect(keyIds('ada')).toEqual(['k2', 'k1']);
  store.removeUnused(NOW + 11);
  expect(keyIds('ada')).toEqual(['k2']);
});
