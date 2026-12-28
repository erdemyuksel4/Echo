import React, { useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import {
  ALL_PERMISSIONS,
  coversAll,
  MAX_ROLES,
  NAME_COLORS,
  PERMISSIONS,
  ROLE_NAME_MAX_LENGTH,
  type Permission,
  type Role,
} from '@echo/shared';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { canActOn, ownPermissions } from '../services/permissions';
import { wsService } from '../services/websocket';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useRoleStore } from '../stores/useRoleStore';
import { Avatar } from './ui/Avatar';
import { Backdrop } from './ui/Backdrop';

const COLORS = Object.values(NAME_COLORS);
type Draft = { roleId?: string; name: string; color: string; permissions: Permission[] };
const NEW_ROLE: Draft = { name: '', color: NAME_COLORS.coral.hex, permissions: [] };

const RoleEditor: React.FC<{ groupId: string; initial: Draft; onDone: () => void }> = ({
  groupId,
  initial,
  onDone,
}) => {
  const [draft, setDraft] = useState(initial);
  const own = ownPermissions(groupId);
  const isLocked = !coversAll(own, initial.permissions);
  const toggle = (permission: Permission): void =>
    setDraft({
      ...draft,
      permissions: draft.permissions.includes(permission)
        ? draft.permissions.filter((p) => p !== permission)
        : [...draft.permissions, permission],
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.name.trim()) return;
        wsService.saveRole(groupId, { ...draft, name: draft.name.trim() });
        onDone();
      }}
    >
      <fieldset disabled={isLocked} className="space-y-4">
        <label className="block text-xs font-semibold text-fg-soft">
          Rolün adı
          <input
            autoFocus
            value={draft.name}
            maxLength={ROLE_NAME_MAX_LENGTH}
            placeholder="Örneğin Moderatör"
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="mt-1.5 h-10 w-full rounded-xl bg-ink px-3 text-sm font-normal text-white"
          />
        </label>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-fg-soft">Rengi</span>
          <div className="flex flex-wrap gap-2">
            {COLORS.map(({ hex, label }) => (
              <button
                key={hex}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={draft.color === hex}
                onClick={() => setDraft({ ...draft, color: hex })}
                style={{ backgroundColor: hex }}
                className="flex h-7 w-7 items-center justify-center rounded-full text-ink"
              >
                {draft.color === hex && <Check className="h-4 w-4" />}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-fg-soft">Yetkileri</span>
          <div className="space-y-1">
            {ALL_PERMISSIONS.map((permission) => (
              <label
                key={permission}
                className={`flex items-center gap-3 rounded-xl bg-card px-3 py-2 ${
                  own.has(permission) ? 'cursor-pointer' : 'opacity-50'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-white">
                    {PERMISSIONS[permission].label}
                  </span>
                  <span className="block text-xs text-fg-mute">{PERMISSIONS[permission].hint}</span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.permissions.includes(permission)}
                  disabled={!own.has(permission)}
                  onChange={() => toggle(permission)}
                  className="h-5 w-5 shrink-0 accent-accent"
                />
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      {isLocked && (
        <p className="text-xs text-fg-mute">
          Bu rolün sende olmayan yetkileri var, bu yüzden değiştiremezsin.
        </p>
      )}
      <div className="flex items-center gap-2">
        {initial.roleId && !isLocked && (
          <button
            type="button"
            className="pill-quiet hover:!bg-rose-950/60 hover:text-rose-400"
            onClick={() => {
              wsService.deleteRole(groupId, initial.roleId!);
              onDone();
            }}
          >
            <Trash2 className="h-4 w-4" />
            Rolü sil
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className="pill-quiet" onClick={onDone}>
          Vazgeç
        </button>
        <button type="submit" className="pill-primary" disabled={isLocked || !draft.name.trim()}>
          Kaydet
        </button>
      </div>
    </form>
  );
};

const RoleDot: React.FC<{ color: string }> = ({ color }) => (
  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />
);

const RolesTab: React.FC<{ groupId: string; roles: Role[] }> = ({ groupId, roles }) => {
  const members = useChatStore((s) => s.groupSnapshots[groupId]?.members) ?? [];
  const [editing, setEditing] = useState<Draft | null>(null);
  if (editing) {
    return <RoleEditor groupId={groupId} initial={editing} onDone={() => setEditing(null)} />;
  }
  return (
    <div className="space-y-2">
      {roles.length === 0 && (
        <p className="rounded-xl bg-card p-4 text-xs text-fg-soft">
          Henüz rol yok. Bir rol oluştur, yetkilerini seç, sonra Üyeler sekmesinden dağıt.
        </p>
      )}
      {roles.map(({ id, name, color, permissions }) => (
        <button
          key={id}
          type="button"
          data-role={name}
          onClick={() => setEditing({ roleId: id, name, color, permissions })}
          className="flex w-full items-center gap-3 rounded-xl bg-card px-3 py-2.5 text-left hover:bg-raised"
        >
          <RoleDot color={color} />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{name}</span>
          <span className="shrink-0 text-xs text-fg-mute">
            {permissions.length} yetki · {members.filter((m) => m.roleIds?.includes(id)).length}{' '}
            kişi
          </span>
        </button>
      ))}
      {roles.length < MAX_ROLES && (
        <button type="button" className="pill-primary" onClick={() => setEditing(NEW_ROLE)}>
          <Plus className="h-4 w-4" />
          Rol oluştur
        </button>
      )}
    </div>
  );
};

const MembersTab: React.FC<{ groupId: string; roles: Role[] }> = ({ groupId, roles }) => {
  const members = useChatStore((s) => s.groupSnapshots[groupId]?.members) ?? [];
  const myUserId = useAuthStore((s) => s.identity?.userId);
  const myColor = useAuthStore((s) => s.identity?.avatarColor);
  const own = ownPermissions(groupId);
  if (roles.length === 0) {
    return (
      <p className="rounded-xl bg-card p-4 text-xs text-fg-soft">
        Önce Roller sekmesinden bir rol oluştur.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {members.map((member) => {
        const isReachable = member.userId === myUserId || canActOn(groupId, member.userId);
        return (
          <div
            key={member.userId}
            data-member={member.displayName}
            className="rounded-xl bg-card p-3"
          >
            <div className="flex items-center gap-3">
              <Avatar
                id={member.userId}
                name={member.displayName}
                color={member.userId === myUserId ? myColor : undefined}
                size={28}
              />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                {member.displayName}
              </span>
              {member.role === 'owner' && (
                <span className="shrink-0 text-xs text-fg-mute">Kurucu, bütün yetkiler</span>
              )}
            </div>
            {member.role !== 'owner' && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {roles.map((role) => {
                  const hasRole = member.roleIds?.includes(role.id) ?? false;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      aria-pressed={hasRole}
                      disabled={!isReachable || !coversAll(own, role.permissions)}
                      onClick={() =>
                        wsService.setMemberRole(groupId, {
                          userId: member.userId,
                          roleId: role.id,
                          hasRole: !hasRole,
                        })
                      }
                      className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        hasRole ? 'bg-accent text-white' : 'bg-raised text-fg-soft hover:text-white'
                      }`}
                    >
                      <RoleDot color={role.color} />
                      {role.name}
                      {hasRole && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const NONE: Role[] = [];

export const GroupSettingsDialog: React.FC<{
  groupId: string;
  groupName: string;
  onClose: () => void;
}> = ({ groupId, groupName, onClose }) => {
  const roles = useRoleStore((s) => s.roles[groupId]) ?? NONE;
  const [tab, setTab] = useState<'roles' | 'members'>('roles');
  useEscapeClose(true, onClose);
  return (
    <Backdrop onClose={onClose}>
      <div
        role="dialog"
        aria-label="Grup ayarları"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-panel p-5"
      >
        <div className="mb-4 flex items-center gap-2">
          <h2 className="panel-title min-w-0 flex-1 truncate">{groupName} ayarları</h2>
          <button type="button" onClick={onClose} className="icon-button" title="Kapat">
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div role="tablist" className="mb-4 flex gap-1">
          {(['roles', 'members'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={tab === id ? 'pill-primary' : 'pill-quiet'}
            >
              {id === 'roles' ? 'Roller' : 'Üyeler'}
            </button>
          ))}
        </div>
        <div className="min-h-0 overflow-y-auto bg-panel">
          {tab === 'roles' ? (
            <RolesTab groupId={groupId} roles={roles} />
          ) : (
            <MembersTab groupId={groupId} roles={roles} />
          )}
        </div>
      </div>
    </Backdrop>
  );
};
