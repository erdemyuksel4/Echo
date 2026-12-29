import React from 'react';
import {
  EVERYDAY_PERMISSIONS,
  MANAGEMENT_PERMISSIONS,
  PERMISSIONS,
  type Permission,
  type Permissions,
} from '@echo/shared';
import { Switch } from '../ui/SettingRow';

interface Props {
  granted: Permission[];
  /** What the person looking at this has; nobody can hand out more. */
  own: Permissions;
  /** Everyday permissions that everybody has anyway. */
  everyone?: Permission[];
  isLocked?: boolean;
  onToggle: (permission: Permission) => void;
}

export const PermissionGroup: React.FC<
  Props & { title: string; hint?: string; permissions: Permission[] }
> = ({ title, hint, permissions, granted, own, everyone, isLocked, onToggle }) => (
  <section className="space-y-2">
    <h3 className="section-label">{title}</h3>
    {hint && <p className="text-xs text-fg-mute">{hint}</p>}
    <div className="divide-y divide-line rounded-xl border border-line bg-card">
      {permissions.map((permission) => {
        const isGivenToAll = everyone?.includes(permission) ?? false;
        return (
          <div key={permission} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{PERMISSIONS[permission].label}</p>
              <p className="text-xs text-fg-mute">
                {isGivenToAll ? 'Zaten herkeste var' : PERMISSIONS[permission].hint}
              </p>
            </div>
            <Switch
              label={PERMISSIONS[permission].label}
              isOn={isGivenToAll || granted.includes(permission)}
              isDisabled={isLocked || isGivenToAll || !own.has(permission)}
              onToggle={() => onToggle(permission)}
            />
          </div>
        );
      })}
    </div>
  </section>
);

export const RolePermissions: React.FC<Props> = (props) => (
  <>
    <PermissionGroup {...props} title="Yönetim yetkileri" permissions={MANAGEMENT_PERMISSIONS} />
    <PermissionGroup
      {...props}
      title="Günlük yetkiler"
      hint="Herkesten kaldırdığın bir yetkiyi burada yalnızca bu role verebilirsin."
      permissions={EVERYDAY_PERMISSIONS}
    />
  </>
);
