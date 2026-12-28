import {
  outranks,
  permissionsOf,
  type GroupMember,
  type Permission,
  type Permissions,
} from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { rolesOf, useRoleStore } from '../stores/useRoleStore';

/** The server checks everything again; this only decides what is offered. */

function memberOf(groupId: string, userId: string | undefined): GroupMember | undefined {
  const { activeGroupId, members, groupSnapshots } = useChatStore.getState();
  const list = groupId === activeGroupId ? members : groupSnapshots[groupId]?.members;
  return list?.find((m) => m.userId === userId);
}

const ownId = (): string | undefined => useAuthStore.getState().identity?.userId;

export const ownPermissions = (groupId: string): Permissions =>
  permissionsOf(memberOf(groupId, ownId()), rolesOf(groupId));

export const can = (groupId: string, permission: Permission): boolean =>
  ownPermissions(groupId).has(permission);

export function canActOn(groupId: string, userId: string): boolean {
  const target = memberOf(groupId, userId);
  return target !== undefined && outranks(memberOf(groupId, ownId()), target, rolesOf(groupId));
}

/** `can` for components, which follow every change of the roles. */
export function useCan(groupId: string | null, permission: Permission): boolean {
  useRoleStore((s) => s.roles[groupId ?? '']);
  useChatStore((s) => s.members);
  return groupId !== null && can(groupId, permission);
}
