import {
  EVERYDAY_PERMISSIONS,
  EveryonePermissionsSchema,
  MAX_ROLES,
  RoleSchema,
  coversAll,
  outranks,
  permissionsOf,
  type ClientMemberRolePayload,
  type ClientRoleSavePayload,
  type Permission,
  type Permissions,
  type Role,
  type RoleHolder,
  type ServerRolesUpdatedPayload,
} from '@echo/shared';
import { firstRow, type Sql } from './sql';

type Holder = RoleHolder & { userId: string };

/** Kept as a role that is never listed, so it cannot be given, renamed or deleted. */
const EVERYONE = 'everyone';

const NOT_ALLOWED = 'Bunun için yetkin yok';

/** The group's roles and who has them. Changes return why they were refused, or null. */
export class RoleStore {
  constructor(private readonly sql: Sql) {}

  prepare(): void {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, permissions TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS member_roles (
        user_id TEXT NOT NULL, role_id TEXT NOT NULL, PRIMARY KEY (user_id, role_id)
      )`,
    );
  }

  list(): Role[] {
    return [
      ...this.sql.exec(`SELECT * FROM roles WHERE id != ? ORDER BY created_at, id`, EVERYONE),
    ].map((row) => RoleSchema.parse({ ...row, permissions: String(row.permissions).split(',') }));
  }

  everyone(): Permission[] {
    const row = firstRow(this.sql.exec(`SELECT permissions FROM roles WHERE id = ?`, EVERYONE));
    return row
      ? EveryonePermissionsSchema.parse(String(row.permissions).split(','))
      : EVERYDAY_PERMISSIONS;
  }

  setEveryone(actorId: string, permissions: Permission[], now: number): string | null {
    const own = this.permissions(actorId);
    const before = this.everyone();
    const changed = EVERYDAY_PERMISSIONS.filter(
      (p) => before.includes(p) !== permissions.includes(p),
    );
    if (!own.has('manageRoles') || !coversAll(own, changed)) return NOT_ALLOWED;
    this.sql.exec(
      `INSERT INTO roles (id, name, color, permissions, created_at) VALUES (?, '', '', ?, ?)
       ON CONFLICT(id) DO UPDATE SET permissions = excluded.permissions`,
      EVERYONE,
      permissions.join(','),
      now,
    );
    return null;
  }

  state(): ServerRolesUpdatedPayload {
    const memberRoles: Record<string, string[]> = {};
    for (const row of this.sql.exec(`SELECT user_id, role_id FROM member_roles`)) {
      (memberRoles[String(row.user_id)] ??= []).push(String(row.role_id));
    }
    return { roles: this.list(), memberRoles, everyone: this.everyone() };
  }

  can(userId: string, permission: Permission): boolean {
    return this.permissions(userId).has(permission);
  }

  private permissions(userId: string): Permissions {
    return permissionsOf(this.holder(userId) ?? undefined, this.list(), this.everyone());
  }

  /** Whether somebody may use this permission against another member. */
  canActOn(actorId: string, targetId: string, permission: Permission): boolean {
    const target = this.holder(targetId);
    return (
      actorId !== targetId &&
      target !== null &&
      this.can(actorId, permission) &&
      outranks(this.holder(actorId) ?? undefined, target, this.list())
    );
  }

  save(actorId: string, role: ClientRoleSavePayload, newId: string, now: number): string | null {
    const roles = this.list();
    const own = this.permissions(actorId);
    const existing = roles.find(({ id }) => id === role.roleId);
    if (role.roleId && !existing) return 'Bu rol silinmiş';
    if (
      !own.has('manageRoles') ||
      !coversAll(own, [...role.permissions, ...(existing?.permissions ?? [])])
    ) {
      return NOT_ALLOWED;
    }
    if (!existing && roles.length >= MAX_ROLES) return `En fazla ${MAX_ROLES} rol olabilir`;
    this.sql.exec(
      `INSERT INTO roles (id, name, color, permissions, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color,
         permissions = excluded.permissions`,
      existing?.id ?? newId,
      role.name,
      role.color,
      role.permissions.join(','),
      now,
    );
    return null;
  }

  remove(actorId: string, roleId: string): string | null {
    if (!this.mayHandle(actorId, roleId)) return NOT_ALLOWED;
    this.sql.exec(`DELETE FROM member_roles WHERE role_id = ?`, roleId);
    this.sql.exec(`DELETE FROM roles WHERE id = ?`, roleId);
    return null;
  }

  assign(actorId: string, { userId, roleId, hasRole }: ClientMemberRolePayload): string | null {
    const target = this.holder(userId);
    if (!target) return 'Bu kişi grubun üyesi değil';
    const isReachable =
      actorId === userId || outranks(this.holder(actorId) ?? undefined, target, this.list());
    if (!isReachable || !this.mayHandle(actorId, roleId)) return NOT_ALLOWED;
    this.sql.exec(
      hasRole
        ? `INSERT OR IGNORE INTO member_roles (user_id, role_id) VALUES (?, ?)`
        : `DELETE FROM member_roles WHERE user_id = ? AND role_id = ?`,
      userId,
      roleId,
    );
    return null;
  }

  memberLeft(userId: string): void {
    this.sql.exec(`DELETE FROM member_roles WHERE user_id = ?`, userId);
  }

  /** A role can only be handled by somebody who has everything that it allows. */
  private mayHandle(actorId: string, roleId: string): boolean {
    const role = this.list().find(({ id }) => id === roleId);
    const own = this.permissions(actorId);
    return role !== undefined && own.has('manageRoles') && coversAll(own, role.permissions);
  }

  private holder(userId: string): Holder | null {
    const row = firstRow(
      this.sql.exec(`SELECT role FROM members WHERE user_id = ? AND banned = 0`, userId),
    );
    if (!row) return null;
    const roleIds = [
      ...this.sql.exec(`SELECT role_id FROM member_roles WHERE user_id = ?`, userId),
    ].map((r) => String(r.role_id));
    return { userId, role: row.role as Holder['role'], roleIds };
  }
}
