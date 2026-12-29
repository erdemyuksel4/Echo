import { beforeEach, describe, expect, it } from 'vitest';
import { ClientGroupSettingsPayloadSchema, DEFAULT_GROUP_SETTINGS } from '@echo/shared';
import { GroupSettingsStore, neededFor } from '../src/durable/groupSettings';
import type { Sql } from '../src/durable/sql';
import { testSql } from './sqlite';

let sql: Sql;
let store: GroupSettingsStore;

beforeEach(() => {
  sql = testSql(`CREATE TABLE group_meta (id TEXT, name TEXT);
    CREATE TABLE channels (id TEXT, position INTEGER);
    INSERT INTO group_meta VALUES ('g', 'Old');
    INSERT INTO channels VALUES ('a', 0), ('b', 1), ('c', 99);`);
  store = new GroupSettingsStore(sql);
  store.prepare();
});

describe('group settings', () => {
  it('start with defaults and change one at a time', () => {
    expect(store.read()).toEqual(DEFAULT_GROUP_SETTINGS);
    store.change({ slowModeSeconds: 10 });
    store.change({ name: 'New', isJoinPaused: true });
    expect(store.read()).toMatchObject({ slowModeSeconds: 10, isJoinPaused: true });
    expect([...sql.exec(`SELECT name FROM group_meta`)][0]?.name).toBe('New');
  });

  it('need the permission of what is changed', () => {
    expect(neededFor({ isJoinPaused: false })).toEqual(['manageGroup']);
    expect(neededFor({ description: '' })).toEqual(['editGroup']);
    expect(neededFor({ name: 'Name', isJoinPaused: true })).toEqual(['manageGroup', 'editGroup']);
    expect(neededFor({})).toEqual([]);
  });

  it('refuse values that make no sense', () => {
    for (const bad of [{ name: 'x' }, { slowModeSeconds: -1 }, { description: 'a'.repeat(201) }]) {
      expect(ClientGroupSettingsPayloadSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('make everybody wait between messages in slow mode', () => {
    store.noteSent('ada', 1000);
    expect(store.slowModeWait('ada', 2000)).toBe(0);
    store.change({ slowModeSeconds: 10 });
    expect(store.slowModeWait('ada', 2000)).toBe(9000);
    expect(store.slowModeWait('ada', 11_000)).toBe(0);
    expect(store.slowModeWait('bob', 2000)).toBe(0);
  });

  it('silence somebody until the time is up', () => {
    store.silence('ada', 10, 0);
    expect(store.isSilenced('ada', 599_999)).toBe(true);
    expect(store.isSilenced('ada', 600_000)).toBe(false);
    expect(store.silences(0)).toEqual({ ada: 600_000 });
    store.silence('ada', 0, 1);
    expect(store.isSilenced('ada', 2)).toBe(false);
  });

  it('ban and forgive', () => {
    store.ban('ada', 'Ada', 'owner', 5);
    expect(store.isBanned('ada')).toBe(true);
    expect(store.bans()).toEqual([{ userId: 'ada', displayName: 'Ada', bannedAt: 5 }]);
    store.unban('ada');
    expect(store.isBanned('ada')).toBe(false);
  });

  it('note the allowed picture beside the settings', () => {
    expect(store.photoSig()).toBeUndefined();
    store.allowPhoto('aa');
    store.allowPhoto('bb');
    store.change({ slowModeSeconds: 5 });
    expect(store.photoSig()).toBe('bb');
    expect(store.read().slowModeSeconds).toBe(5);
  });

  it('put channels in order', () => {
    store.orderChannels(['c', 'a', 'unknown', 'b']);
    const rows = [...sql.exec(`SELECT id FROM channels ORDER BY position`)];
    expect(rows.map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
});
