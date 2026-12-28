import { beforeEach, describe, expect, it } from 'vitest';
import type { Permission } from '@echo/shared';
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
    expect(store.state()).toEqual({ roles: [], memberRoles: {} });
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
    expect(store.canRemove('ada', 'bob')).toBe(true);
    expect(store.canRemove('ada', 'owner')).toBe(false);
    expect(store.canRemove('ada', 'ada')).toBe(false);
    expect(give('ada', 'owner', 'r1')).not.toBeNull();
    give('owner', 'bob', 'r1');
    expect(store.canRemove('ada', 'bob')).toBe(false);
    expect(give('ada', 'bob', 'r1', false)).not.toBeNull();
    expect(store.canRemove('owner', 'bob')).toBe(true);
  });

  it('are gone when a member leaves', () => {
    save('owner', ['kickMembers']);
    give('owner', 'ada', 'r1');
    store.memberLeft('ada');
    expect(store.can('ada', 'kickMembers')).toBe(false);
    expect(give('owner', 'stranger', 'r1')).not.toBeNull();
  });
});
