import React, { useState } from 'react';
import { Ban, Check, ChevronDown, MicOff, Search, UserMinus } from 'lucide-react';
import { coversAll, SILENCE_MINUTES, type GroupMember, type Role } from '@echo/shared';
import { useSilencedUntil } from '../../hooks/useWriteBlock';
import { banMember, removeMember } from '../../services/invite';
import {
  disconnectMember,
  formatUntil,
  SILENCE_LABELS,
  silenceMember,
} from '../../services/moderation';
import { can, canActOn, ownPermissions } from '../../services/permissions';
import { wsService } from '../../services/websocket';
import { useAuthStore } from '../../stores/useAuthStore';
import type { Confirmation } from '../../stores/useDialogStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { ConfirmDialog } from '../ConfirmDialog';
import { Avatar } from '../ui/Avatar';
import { RoleDot } from './RolesTab';

const RoleChips: React.FC<{ groupId: string; member: GroupMember; roles: Role[] }> = ({
  groupId,
  member,
  roles,
}) => {
  const myUserId = useAuthStore((s) => s.identity?.userId);
  const own = ownPermissions(groupId);
  const isReachable = member.userId === myUserId || canActOn(groupId, member.userId);
  if (roles.length === 0) {
    return (
      <p className="text-xs text-fg-mute">Rol dağıtmak için önce Roller sekmesinden oluştur.</p>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {roles.map((role) => {
        const hasRole = member.roleIds?.includes(role.id) ?? false;
        return (
          <button
            key={role.id}
            type="button"
            data-role-chip={role.name}
            aria-pressed={hasRole}
            disabled={!own.has('manageRoles') || !isReachable || !coversAll(own, role.permissions)}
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
  );
};

const MemberActions: React.FC<{ groupId: string; member: GroupMember; silencedUntil: number }> = ({
  groupId,
  member: { userId, displayName },
  silencedUntil,
}) => {
  const [asking, setAsking] = useState<Confirmation | null>(null);
  const channels = useVoiceStore((s) => s.channelParticipants);
  if (!canActOn(groupId, userId)) return null;
  const isInVoice = Object.values(channels).some((list) => list.some((p) => p.userId === userId));

  return (
    <div className="flex flex-wrap items-center gap-2">
      {can(groupId, 'silenceMembers') && (
        <select
          aria-label={`${displayName} için susturma`}
          value={silencedUntil ? 'on' : '0'}
          onChange={(e) => silenceMember(groupId, userId, Number(e.target.value))}
          className="rounded-full bg-raised px-3 py-2 text-xs font-semibold text-fg-soft"
        >
          <option value="0">{silencedUntil ? 'Susturmayı kaldır' : 'Yazabilir'}</option>
          {silencedUntil > 0 && (
            <option value="on" disabled>
              Susturuldu
            </option>
          )}
          {SILENCE_MINUTES.map((minutes) => (
            <option key={minutes} value={minutes}>
              {SILENCE_LABELS[minutes]} sustur
            </option>
          ))}
        </select>
      )}
      {isInVoice && can(groupId, 'disconnectMembers') && (
        <button
          type="button"
          className="pill-quiet !bg-raised"
          onClick={() => disconnectMember(groupId, userId)}
        >
          <MicOff className="h-4 w-4" />
          Sesten çıkar
        </button>
      )}
      {can(groupId, 'kickMembers') && (
        <button
          type="button"
          className="pill-quiet !bg-raised hover:text-rose-400"
          onClick={() =>
            setAsking({
              title: `${displayName} gruptan çıkarılsın mı?`,
              text: 'Grubu artık göremez, yazdığı mesajlar kalır. Davet kodu da yenilenir.',
              action: 'Gruptan çıkar',
              onConfirm: () => removeMember(groupId, userId),
            })
          }
        >
          <UserMinus className="h-4 w-4" />
          Çıkar
        </button>
      )}
      {can(groupId, 'banMembers') && (
        <button
          type="button"
          className="pill-quiet !bg-raised hover:text-rose-400"
          onClick={() =>
            setAsking({
              title: `${displayName} yasaklansın mı?`,
              text: 'Gruptan çıkarılır, davet kodu yenilenir. Yasağı kaldırana kadar bu hesapla geri gelemez.',
              action: 'Yasakla',
              onConfirm: () => banMember(groupId, userId),
            })
          }
        >
          <Ban className="h-4 w-4" />
          Yasakla
        </button>
      )}
      {asking && <ConfirmDialog {...asking} onClose={() => setAsking(null)} />}
    </div>
  );
};

const MemberRow: React.FC<{ groupId: string; member: GroupMember; roles: Role[] }> = ({
  groupId,
  member,
  roles,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const identity = useAuthStore((s) => s.identity);
  const silencedUntil = useSilencedUntil(groupId, member.userId);
  const isOwner = member.role === 'owner';
  const names = roles.filter((r) => member.roleIds?.includes(r.id)).map((r) => r.name);
  const summary = isOwner ? 'Kurucu, bütün yetkiler' : names.join(', ') || 'Rolü yok';

  return (
    <div data-member={member.displayName} className="rounded-xl border border-line bg-card">
      <button
        type="button"
        aria-expanded={isOpen}
        disabled={isOwner}
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <Avatar
          id={member.userId}
          name={member.displayName}
          color={member.userId === identity?.userId ? identity.avatarColor : undefined}
          size={32}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-white">
            {member.displayName}
          </span>
          <span className="block truncate text-xs text-fg-mute">
            {silencedUntil
              ? `Susturuldu. ${formatUntil(silencedUntil)} yazabilir`
              : `${summary} · ${new Date(member.joinedAt).toLocaleDateString('tr-TR')} tarihinde katıldı`}
          </span>
        </span>
        {!isOwner && (
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-fg-mute transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </button>
      {isOpen && (
        <div className="space-y-3 px-4 pb-4">
          <RoleChips groupId={groupId} member={member} roles={roles} />
          <MemberActions groupId={groupId} member={member} silencedUntil={silencedUntil} />
        </div>
      )}
    </div>
  );
};

export const MembersTab: React.FC<{ groupId: string; roles: Role[]; members: GroupMember[] }> = ({
  groupId,
  roles,
  members,
}) => {
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLocaleLowerCase('tr');
  const shown = members.filter((m) => m.displayName.toLocaleLowerCase('tr').includes(wanted));
  return (
    <div className="space-y-2">
      <label className="flex h-10 items-center gap-2 rounded-xl bg-ink px-3">
        <Search className="h-4 w-4 shrink-0 text-fg-mute" />
        <input
          value={query}
          aria-label="Üye ara"
          placeholder={`${members.length} üye içinde ara`}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-white focus:outline-none"
        />
      </label>
      {shown.map((member) => (
        <MemberRow key={member.userId} groupId={groupId} member={member} roles={roles} />
      ))}
      {shown.length === 0 && <p className="text-xs text-fg-mute">Bu adda bir üye yok.</p>}
    </div>
  );
};
