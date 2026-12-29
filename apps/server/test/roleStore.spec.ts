import { beforeEach, describe, expect, it } from 'vitest';
import { EVERYDAY_PERMISSIONS, type Permission } from '@echo/shared';
import { RoleStore } from '../src/durable/roleStore';
import type { Sql } from '../src/durable/sql';
import { testSql } from './sqlite';

let sql: Sql;
let store: RoleStore;
let count = 0;

beforeEach(() => {
  count = 0;
  sql = testSql(
    `CREATE TABLE members (user_id TEXT PRIMARY KEY, role TEXT, banned INTEGER DEFAULT 0);`,
  );
  store = new RoleStore(sql);
  store.prepare();
  for (const [id, role] of [
    ['owner', 'owner'],
    ['ada', 'member'],
    ['bob', 'member'],
  ] as const) {
    sql.exec(`INSERT INTO members (user_id, role) VALUES (?, ?)`, id, role);
  }
});

const save = (actor: string, permissions: Permission[], roleId?: string) =>
  store.save(actor, { roleId, name: 'Rol', color: '#ffffff', permissions }, `r${++count}`, count);
const give = (actor: string, userId: string, roleId: string, hasRole = true) =>
  store.assign(actor, { userId, roleId, hasRole });

describe('roles', () => {
  it('give their permissions until they are taken away or deleted', () => {
    expect(store.can('owner', 'manageChannels')).toBe(true);
    expect(store.can('ada', 'manageChannels')).toBe(false);
    expect(save('owner', ['manageChannels'])).toBeNull();
    expect(give('owner', 'ada', 'r1')).toBeNull();
    expect(store.can('ada', 'manageChannels')).toBe(true);
    expect(store.can('ada', 'kickMembers')).toBe(false);
    expect(store.state()).toMatchObject({ roles: [{ id: 'r1' }], memberRoles: { ada: ['r1'] } });
    give('owner', 'ada', 'r1', false);
    expect(store.can('ada', 'manageChannels')).toBe(false);
    give('owner', 'ada', 'r1');
    expect(store.remove('owner', 'r1')).toBeNull();
    expect(store.can('ada', 'manageChannels')).toBe(false);
    expect(store.state()).toEqual({ roles: [], memberRoles: {}, everyone: EVERYDAY_PERMISSIONS });
  });

  it('cannot be touched without the permission', () => {
    save('owner', []);
    expect(save('ada', [])).not.toBeNull();
    expect(give('ada', 'ada', 'r1')).not.toBeNull();
    expect(store.remove('ada', 'r1')).not.toBeNull();
    expect(save('stranger', [])).not.toBeNull();
  });

  it('never let somebody hand out more than they have', () => {
    save('owner', ['manageRoles', 'manageChannels']);
    save('owner', ['kickMembers']);
    give('owner', 'ada', 'r1');
    expect(save('ada', ['kickMembers'])).not.toBeNull();
    expect(save('ada', ['manageChannels', 'kickMembers'], 'r1')).not.toBeNull();
    expect(save('ada', [], 'r2')).not.toBeNull();
    expect(store.remove('ada', 'r2')).not.toBeNull();
    expect(give('ada', 'ada', 'r2')).not.toBeNull();
    expect(save('ada', ['manageChannels'])).toBeNull();
    expect(give('ada', 'bob', `r${count}`)).toBeNull();
  });

  it('do not reach the owner or somebody with the same permissions', () => {
    save('owner', ['manageRoles', 'kickMembers']);
    give('owner', 'ada', 'r1');
    expect(store.canActOn('ada', 'bob', 'kickMembers')).toBe(true);
    expect(store.canActOn('ada', 'owner', 'kickMembers')).toBe(false);
    expect(store.canActOn('ada', 'ada', 'kickMembers')).toBe(false);
    expect(give('ada', 'owner', 'r1')).not.toBeNull();
    give('owner', 'bob', 'r1');
    expect(store.canActOn('ada', 'bob', 'kickMembers')).toBe(false);
    expect(give('ada', 'bob', 'r1', false)).not.toBeNull();
    expect(store.canActOn('owner', 'bob', 'kickMembers')).toBe(true);
  });

  it('are gone when a member leaves', () => {
    save('owner', ['kickMembers']);
    give('owner', 'ada', 'r1');
    store.memberLeft('ada');
    expect(store.can('ada', 'kickMembers')).toBe(false);
    expect(give('owner', 'stranger', 'r1')).not.toBeNull();
  });

  it('let the group take everyday permissions from everybody and give them to a role', () => {
    expect(store.can('ada', 'sendFiles')).toBe(true);
    const rest = EVERYDAY_PERMISSIONS.filter((p) => p !== 'sendFiles');
    expect(store.setEveryone('ada', rest, 1)).not.toBeNull();
    expect(store.setEveryone('owner', rest, 1)).toBeNull();
    expect(store.can('ada', 'sendFiles')).toBe(false);
    expect(store.can('ada', 'sendMessages')).toBe(true);
    expect(store.can('owner', 'sendFiles')).toBe(true);
    save('owner', ['sendFiles']);
    give('owner', 'ada', 'r1');
    expect(store.can('ada', 'sendFiles')).toBe(true);
    // Nobody without it may give it back, and the hidden role cannot be handled like the others.
    save('owner', ['manageRoles']);
    give('owner', 'bob', 'r2');
    expect(store.setEveryone('bob', EVERYDAY_PERMISSIONS, 1)).not.toBeNull();
    expect(give('owner', 'bob', 'everyone')).not.toBeNull();
    expect(store.remove('owner', 'everyone')).not.toBeNull();
    expect(store.list()).toHaveLength(2);
  });

  it('do not protect somebody only because of an everyday permission', () => {
    store.setEveryone('owner', [], 1);
    save('owner', ['silenceMembers']);
    save('owner', ['playMusic']);
    give('owner', 'ada', 'r1');
    give('owner', 'bob', 'r2');
    expect(store.canActOn('ada', 'bob', 'silenceMembers')).toBe(true);
    expect(store.canActOn('bob', 'ada', 'silenceMembers')).toBe(false);
  });
});
