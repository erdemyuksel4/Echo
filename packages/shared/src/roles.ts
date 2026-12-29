import { z } from 'zod';

/** What only trusted people get. */
const MANAGEMENT = {
  editGroup: { label: 'Grubu düzenle', hint: 'Ad, açıklama, karşılama mesajı ve yavaş mod' },
  changePhoto: { label: 'Fotoğrafı değiştir', hint: 'Grubun fotoğrafını veya GIF’ini seçer' },
  // The key is older than its present meaning.
  manageGroup: { label: 'Davetleri yönet', hint: 'Kodu yeniler, yeni üye alımını durdurur' },
  manageChannels: {
    label: 'Kanalları yönet',
    hint: 'Kanal ekler, sıralar, adını değiştirir, siler',
  },
  manageRoles: { label: 'Rolleri yönet', hint: 'Yalnızca kendinde olan yetkileri verebilir' },
  manageMessages: {
    label: 'Mesajları yönet',
    hint: 'Başkasının mesajını siler, anketini bitirir, yavaş modu beklemez',
  },
  silenceMembers: { label: 'Üye sustur', hint: 'Bir süre mesaj yazmasını engeller' },
  disconnectMembers: { label: 'Sesten çıkar', hint: 'Kişiyi ses kanalından çıkarır' },
  kickMembers: { label: 'Üye çıkar', hint: 'Yeni davetle geri gelebilir' },
  banMembers: { label: 'Üye yasakla', hint: 'Yasak kalkana kadar geri gelemez' },
} as const;

/** What everybody may do unless the group takes it away. */
const EVERYDAY = {
  inviteMembers: { label: 'Davet et', hint: 'Davet kodunu görür ve paylaşır' },
  sendMessages: { label: 'Mesaj yaz', hint: 'Yazar ve kendi mesajını düzenler' },
  sendFiles: { label: 'Görsel ve dosya gönder', hint: 'Sohbete görsel ve dosya ekler' },
  addReactions: { label: 'Tepki ver', hint: 'Mesajlara emoji bırakır' },
  createPolls: { label: 'Anket aç', hint: 'Yeni anket başlatır' },
  joinVoice: { label: 'Sese katıl', hint: 'Ses kanallarına girer' },
  useCamera: { label: 'Kamera aç', hint: 'Ses kanalında görüntüsünü paylaşır' },
  shareScreen: { label: 'Yayın aç', hint: 'Ekranını veya bir pencereyi paylaşır' },
  playMusic: { label: 'Müzik çal', hint: 'Müzik botunu yönetir' },
} as const;

export const PERMISSIONS = { ...MANAGEMENT, ...EVERYDAY } as const;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as [Permission, ...Permission[]];
export const MANAGEMENT_PERMISSIONS = Object.keys(MANAGEMENT) as Permission[];
export const EVERYDAY_PERMISSIONS = Object.keys(EVERYDAY) as Permission[];

const knownOf = (known: readonly Permission[]) => (list: string[]) =>
  known.filter((p) => list.includes(p));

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
  permissions: z.array(z.string()).transform(knownOf(ALL_PERMISSIONS)),
});
export type Role = z.infer<typeof RoleSchema>;

/** Without an id it is a new role. */
export const ClientRoleSavePayloadSchema = z.object({
  roleId: RoleIdSchema.optional(),
  ...RoleFields,
  permissions: z.array(z.enum(ALL_PERMISSIONS)).max(ALL_PERMISSIONS.length),
});
export type ClientRoleSavePayload = z.infer<typeof ClientRoleSavePayloadSchema>;

/** What people without any role may do; never more than the everyday permissions. */
export const EveryonePermissionsSchema = z
  .array(z.string())
  .transform(knownOf(EVERYDAY_PERMISSIONS));
export const ClientEveryonePayloadSchema = z.object({ permissions: EveryonePermissionsSchema });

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
  everyone: EveryonePermissionsSchema.optional(),
});
export type ServerRolesUpdatedPayload = z.infer<typeof ServerRolesUpdatedPayloadSchema>;

export interface RoleHolder {
  role: 'owner' | 'admin' | 'member';
  roleIds?: string[];
}
export type Permissions = ReadonlySet<Permission>;

export function permissionsOf(
  member: RoleHolder | undefined,
  roles: readonly Role[],
  everyone: readonly Permission[] = EVERYDAY_PERMISSIONS,
): Permissions {
  if (!member) return new Set();
  if (member.role === 'owner') return new Set(ALL_PERMISSIONS);
  const granted = roles
    .filter((role) => member.roleIds?.includes(role.id))
    .flatMap((role) => role.permissions);
  // Kept from before there were roles
  if (member.role === 'admin') granted.push('manageChannels', 'manageMessages');
  return new Set([...everyone, ...granted]);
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
  // Being allowed to play music does not protect anybody from a moderator.
  const managing = (member: RoleHolder): Permissions => permissionsOf(member, roles, []);
  const own = new Set(MANAGEMENT_PERMISSIONS.filter((p) => managing(actor).has(p)));
  const theirs = MANAGEMENT_PERMISSIONS.filter((p) => managing(target).has(p));
  return coversAll(own, theirs) && own.size > theirs.length;
}
