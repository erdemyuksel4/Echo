import { create } from 'zustand';
import type { Role } from '@echo/shared';

/** The roles of every group that was opened, by group id. */
export const useRoleStore = create<{ roles: Record<string, Role[]> }>(() => ({ roles: {} }));

const NONE: Role[] = [];
export const rolesOf = (groupId: string | null | undefined): Role[] =>
  useRoleStore.getState().roles[groupId ?? ''] ?? NONE;

export const setRoles = (groupId: string, roles: Role[]): void =>
  useRoleStore.setState((state) => ({ roles: { ...state.roles, [groupId]: roles } }));

/** Highest first: the role with the most permissions gives a person their mark. */
export const useMemberRoles = (groupId: string | null, roleIds: string[] | undefined): Role[] => {
  const roles = useRoleStore((s) => s.roles[groupId ?? '']) ?? NONE;
  return roles
    .filter((role) => roleIds?.includes(role.id))
    .sort((a, b) => b.permissions.length - a.permissions.length);
};
