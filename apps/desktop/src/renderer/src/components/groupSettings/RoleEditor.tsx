import React, { useState } from 'react';
import { ArrowLeft, Check, Trash2 } from 'lucide-react';
import { coversAll, NAME_COLORS, ROLE_NAME_MAX_LENGTH, type Permission } from '@echo/shared';
import { ownPermissions } from '../../services/permissions';
import { wsService } from '../../services/websocket';
import { useEveryone } from '../../stores/useRoleStore';
import { RolePermissions } from './PermissionList';

const COLORS = Object.values(NAME_COLORS);
export type RoleDraft = {
  roleId?: string;
  name: string;
  color: string;
  permissions: Permission[];
};
export const NEW_ROLE: RoleDraft = { name: '', color: NAME_COLORS.coral.hex, permissions: [] };

export const RoleEditor: React.FC<{
  groupId: string;
  initial: RoleDraft;
  onDone: () => void;
}> = ({ groupId, initial, onDone }) => {
  const [draft, setDraft] = useState(initial);
  const everyone = useEveryone(groupId);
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
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.name.trim()) return;
        wsService.saveRole(groupId, { ...draft, name: draft.name.trim() });
        onDone();
      }}
    >
      <button type="button" className="pill-quiet" onClick={onDone}>
        <ArrowLeft className="h-4 w-4" />
        Bütün roller
      </button>
      {isLocked && (
        <p className="rounded-xl bg-card p-4 text-xs text-fg-soft">
          Bu rolün sende olmayan yetkileri var, bu yüzden değiştiremezsin.
        </p>
      )}
      <fieldset disabled={isLocked} className="space-y-4 rounded-xl border border-line bg-card p-4">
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
      </fieldset>
      <RolePermissions
        granted={draft.permissions}
        own={own}
        everyone={everyone}
        isLocked={isLocked}
        onToggle={toggle}
      />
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
