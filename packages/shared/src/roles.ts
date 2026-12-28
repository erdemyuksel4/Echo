import { z } from 'zod';

export const PERMISSIONS = {
  manageGroup: { label: 'Davet kodunu yenile', hint: 'Eski kod çalışmaz olur' },
  manageChannels: { label: 'Kanalları yönet', hint: 'Kanal ekler, adını değiştirir, siler' },
  manageMessages: { label: 'Mesajları yönet', hint: 'Başkasının mesajını siler, anketini bitirir' },
  kickMembers: { label: 'Üye çıkar', hint: 'Kendinden daha az yetkisi olanları çıkarır' },
  manageRoles: { label: 'Rolleri yönet', hint: 'Yalnızca kendinde olan yetkileri verebilir' },
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as [Permission, ...Permission[]];

export const ROLE_NAME_MAX_LENGTH = 24;
export const MAX_ROLES = 25;

const RoleFields = {
  name: z.string().trim().min(1).max(ROLE_NAME_MAX_LENGTH),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
};
const RoleIdSchema = z.string().min(1).max(40);

export const RoleSchema = z.object({
  id: RoleIdSchema,
  ...RoleFields,
  /** A newer app may know permissions that this one does not. */
  permissions: z
    .array(z.string())
    .transform((list) => ALL_PERMISSIONS.filter((p) => list.includes(p))),
});
export type Role = z.infer<typeof RoleSchema>;

/** Without an id it is a new role. */
export const ClientRoleSavePayloadSchema = z.object({
  roleId: RoleIdSchema.optional(),
  ...RoleFields,
  permissions: z.array(z.enum(ALL_PERMISSIONS)).max(ALL_PERMISSIONS.length),
});
export type ClientRoleSavePayload = z.infer<typeof ClientRoleSavePayloadSchema>;

export const ClientRoleDeletePayloadSchema = z.object({ roleId: RoleIdSchema });

export const ClientMemberRolePayloadSchema = z.object({
  userId: z.string().min(1).max(64),
  roleId: RoleIdSchema,
  hasRole: z.boolean(),
});
export type ClientMemberRolePayload = z.infer<typeof ClientMemberRolePayloadSchema>;

/** Everything about roles at once: it is small and rarely changes. */
export const ServerRolesUpdatedPayloadSchema = z.object({
  roles: z.array(RoleSchema),
  /** Only people who have a role. */
  memberRoles: z.record(z.string(), z.array(z.string())),
});
export type ServerRolesUpdatedPayload = z.infer<typeof ServerRolesUpdatedPayloadSchema>;

export interface RoleHolder {
  role: 'owner' | 'admin' | 'member';
  roleIds?: string[];
}
export type Permissions = ReadonlySet<Permission>;

export function permissionsOf(member: RoleHolder | undefined, roles: readonly Role[]): Permissions {
  if (!member) return new Set();
  if (member.role === 'owner') return new Set(ALL_PERMISSIONS);
  const granted = roles
    .filter((role) => member.roleIds?.includes(role.id))
    .flatMap((role) => role.permissions);
  // Kept from before there were roles
  if (member.role === 'admin') granted.push('manageChannels', 'manageMessages');
  return new Set(granted);
}

export const coversAll = (own: Permissions, needed: Iterable<Permission>): boolean =>
  [...needed].every((permission) => own.has(permission));

/** Whether somebody may take action against another member. */
export function outranks(
  actor: RoleHolder | undefined,
  target: RoleHolder,
  roles: readonly Role[],
): boolean {
  if (!actor || target.role === 'owner') return false;
  if (actor.role === 'owner') return true;
  const own = permissionsOf(actor, roles);
  const theirs = permissionsOf(target, roles);
  return coversAll(own, theirs) && own.size > theirs.size;
}
