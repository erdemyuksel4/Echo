import {
  outranks,
  permissionsOf,
  type GroupMember,
  type Permission,
  type Permissions,
} from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { showToast } from '../stores/useMenuStore';
import { everyoneOf, rolesOf, useRoleStore } from '../stores/useRoleStore';

/** The server checks everything again; this only decides what is offered. */

function memberOf(groupId: string, userId: string | undefined): GroupMember | undefined {
  const { activeGroupId, members, groupSnapshots } = useChatStore.getState();
  const list = groupId === activeGroupId ? members : groupSnapshots[groupId]?.members;
  return list?.find((m) => m.userId === userId);
}

const ownId = (): string | undefined => useAuthStore.getState().identity?.userId;

export const ownPermissions = (groupId: string): Permissions =>
  permissionsOf(memberOf(groupId, ownId()), rolesOf(groupId), everyoneOf(groupId));

export const can = (groupId: string, permission: Permission): boolean =>
  ownPermissions(groupId).has(permission);

export function canActOn(groupId: string, userId: string): boolean {
  const target = memberOf(groupId, userId);
  return target !== undefined && outranks(memberOf(groupId, ownId()), target, rolesOf(groupId));
}

/** For something that starts on this device: says so when the group does not allow it. */
export function checkMay(groupId: string | null, permission: Permission, refusal: string): boolean {
  // Before the group's data arrived nothing is known, and the server decides.
  if (!groupId || !memberOf(groupId, ownId()) || can(groupId, permission)) return true;
  showToast(refusal);
  return false;
}

/** Who else may do something, for what another app may have started without asking the server. */
export function useMembersWho(
  groupId: string,
  permission: Permission,
): (userId: string) => boolean {
  useOwnPermissions(groupId);
  return (userId) => {
    const member = memberOf(groupId, userId);
    const has = permissionsOf(member, rolesOf(groupId), everyoneOf(groupId));
    return member === undefined || has.has(permission);
  };
}

/** For components, which follow every change of the roles. */
export function useOwnPermissions(groupId: string | null): Permissions {
  useRoleStore((s) => s.roles[groupId ?? '']);
  useRoleStore((s) => s.everyone[groupId ?? '']);
  useChatStore((s) => s.members);
  useChatStore((s) => s.groupSnapshots[groupId ?? '']?.members);
  return groupId === null ? new Set() : ownPermissions(groupId);
}

export const useCan = (groupId: string | null, permission: Permission): boolean =>
  useOwnPermissions(groupId).has(permission);
