import { create } from 'zustand';
import { EVERYDAY_PERMISSIONS, type Permission, type Role } from '@echo/shared';

/** The roles of every group that was opened, by group id. */
export const useRoleStore = create<{
  roles: Record<string, Role[]>;
  /** What people without a role may do. */
  everyone: Record<string, Permission[]>;
}>(() => ({ roles: {}, everyone: {} }));

const NONE: Role[] = [];
export const rolesOf = (groupId: string | null | undefined): Role[] =>
  useRoleStore.getState().roles[groupId ?? ''] ?? NONE;

export const everyoneOf = (groupId: string): Permission[] =>
  useRoleStore.getState().everyone[groupId] ?? EVERYDAY_PERMISSIONS;
export const useEveryone = (groupId: string): Permission[] =>
  useRoleStore((s) => s.everyone[groupId]) ?? EVERYDAY_PERMISSIONS;

/** An older server does not say what everybody may do; there it is everything. */
export const setRoles = (
  groupId: string,
  roles: Role[],
  everyone: Permission[] = EVERYDAY_PERMISSIONS,
): void =>
  useRoleStore.setState((state) => ({
    roles: { ...state.roles, [groupId]: roles },
    everyone: { ...state.everyone, [groupId]: everyone },
  }));

/** Highest first: the role with the most permissions gives a person their mark. */
export const useMemberRoles = (groupId: string | null, roleIds: string[] | undefined): Role[] => {
  const roles = useRoleStore((s) => s.roles[groupId ?? '']) ?? NONE;
  return roles
    .filter((role) => roleIds?.includes(role.id))
    .sort((a, b) => b.permissions.length - a.permissions.length);
};
