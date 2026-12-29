import React, { useState } from 'react';
import { ChevronRight, Plus, Users } from 'lucide-react';
import {
  EVERYDAY_PERMISSIONS,
  MAX_ROLES,
  WsClientEvents,
  type GroupMember,
  type Permission,
  type Role,
} from '@echo/shared';
import { ownPermissions } from '../../services/permissions';
import { wsService } from '../../services/websocket';
import { useEveryone } from '../../stores/useRoleStore';
import { PermissionGroup } from './PermissionList';
import { NEW_ROLE, RoleEditor, type RoleDraft } from './RoleEditor';

export const RoleDot: React.FC<{ color: string }> = ({ color }) => (
  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />
);

export const RolesTab: React.FC<{ groupId: string; roles: Role[]; members: GroupMember[] }> = ({
  groupId,
  roles,
  members,
}) => {
  const [editing, setEditing] = useState<RoleDraft | null>(null);
  const everyone = useEveryone(groupId);
  if (editing) {
    return <RoleEditor groupId={groupId} initial={editing} onDone={() => setEditing(null)} />;
  }

  const toggleForAll = (permission: Permission): void =>
    wsService.changeGroup(groupId, WsClientEvents.ROLE_EVERYONE, {
      permissions: EVERYDAY_PERMISSIONS.filter((p) => everyone.includes(p) !== (p === permission)),
    });

  return (
    <>
      <section className="space-y-2">
        <h3 className="section-label">Roller</h3>
        {roles.length === 0 && (
          <p className="rounded-xl border border-line bg-card p-4 text-xs text-fg-soft">
            Henüz rol yok. Bir rol oluştur, yetkilerini seç, sonra Üyeler sekmesinden dağıt.
          </p>
        )}
        {roles.map(({ id, name, color, permissions }) => (
          <button
            key={id}
            type="button"
            data-role={name}
            onClick={() => setEditing({ roleId: id, name, color, permissions })}
            className="flex w-full items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-left hover:bg-raised"
          >
            <RoleDot color={color} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{name}</span>
            <span className="shrink-0 text-xs text-fg-mute">
              {permissions.length} yetki · {members.filter((m) => m.roleIds?.includes(id)).length}{' '}
              kişi
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-fg-mute" />
          </button>
        ))}
        {roles.length < MAX_ROLES && (
          <button type="button" className="pill-primary" onClick={() => setEditing(NEW_ROLE)}>
            <Plus className="h-4 w-4" />
            Rol oluştur
          </button>
        )}
      </section>
      <div data-everyone className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-white">
          <Users className="h-4 w-4 text-accent-soft" />
          Herkes
        </p>
        <PermissionGroup
          title="Rolü olmayanlar dahil bütün üyeler bunları yapabilir"
          permissions={EVERYDAY_PERMISSIONS}
          granted={everyone}
          own={ownPermissions(groupId)}
          onToggle={toggleForAll}
        />
      </div>
    </>
  );
};
