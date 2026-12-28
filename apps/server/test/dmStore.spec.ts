import { beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/durable/sql';
import { DmStore } from '../src/durable/dmStore';
import { testSql, USER } from './sqlite';

const NOW = 1_800_000_000_000;
const ada = { userId: 'ADA', name: 'Ada', color: '#112233' };

describe('direct messages', () => {
  let sql: Sql;
  let store: DmStore;
  const receive = (content: string, now = NOW) => {
    const message = store.createMessage(ada, 'ME', content, now);
    store.saveReceived(message);
    return message;
  };

  beforeEach(() => {
    sql = testSql(USER);
    store = new DmStore(sql);
    [...sql.exec(`INSERT INTO memberships VALUES ('group1', 'G', 1)`)];
  });

  it('come only from people in a common group or an open conversation', () => {
    expect(store.mayReceiveFrom('ADA', [])).toBe(false);
    expect(store.mayReceiveFrom('ADA', ['other'])).toBe(false);
    expect(store.mayReceiveFrom('ADA', ['other', 'GROUP1'])).toBe(true);

    receive('selam');
    [...sql.exec(`DELETE FROM memberships`)];
    expect(store.mayReceiveFrom('ADA', [])).toBe(true);
    store.deleteThread('ADA');
    expect(store.mayReceiveFrom('ADA', [])).toBe(false);
  });

  it('are recognised when they are sent again, for a while', () => {
    const message = store.createMessage({ ...ada, userId: 'ME' }, 'ADA', 'selam', NOW);
    store.saveSent(message, {}, 'client-1');
    expect(store.findSent('ADA', 'client-1', NOW + 1000)).toEqual(message);
    expect(store.findSent('ADA', 'client-2', NOW + 1000)).toBeNull();
    expect(store.findSent('BOB', 'client-1', NOW + 1000)).toBeNull();
    expect(store.findSent('ADA', 'client-1', NOW + 60 * 60_000)).toBeNull();
  });

  it('name the other person as the app knows them, until they write themselves', () => {
    const sent = store.createMessage({ ...ada, userId: 'ME' }, 'ADA', 'selam', NOW);
    store.saveSent(sent, {}, undefined);
    expect(store.threads()[0]?.peerName).toBe('ADA');
    store.saveSent({ ...sent, id: 'B' }, { name: 'Ada (iş)' }, undefined);
    expect(store.threads()[0]?.peerName).toBe('Ada (iş)');
    receive('merhaba');
    expect(store.threads()[0]).toMatchObject({ peerName: 'Ada', unreadCount: 1 });
    store.markRead('ADA', 'x');
    expect(store.threads()[0]?.unreadCount).toBe(0);
  });

  it('are read page by page', () => {
    const ids = Array.from({ length: 5 }, (_, i) => receive(`m${i}`, NOW + i).id);
    const last = store.history('ADA', undefined, 2);
    expect(last.messages.map((m) => m.content)).toEqual(['m3', 'm4']);
    expect(last.hasMore).toBe(true);
    const first = store.history('ADA', ids[3], 3);
    expect(first.messages.map((m) => m.content)).toEqual(['m0', 'm1', 'm2']);
    expect(first.hasMore).toBe(false);
  });
});
