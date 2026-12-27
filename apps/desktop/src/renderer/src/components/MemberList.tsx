import React, { useState } from 'react';
import { Crown, Shield, MessageSquare } from 'lucide-react';
import { UserAudioState, computeAudioState } from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useDmStore } from '../stores/useDmStore';
import { Avatar } from './ui/Avatar';
import { colorFor } from './ui/colors';
import { UserContextMenu, type ContextMenuUser } from './UserContextMenu';

export const MemberList: React.FC = () => {
  const { members, activeGroupId } = useChatStore();
  const { identity } = useAuthStore();
  const { channelParticipants, audioState } = useVoiceStore();
  const [contextMenu, setContextMenu] = useState<{
    user: ContextMenuUser;
    position: { x: number; y: number };
  } | null>(null);

  if (!activeGroupId) return null;

  const onlineMembers = members.filter((m) => m.status === 'online');
  const offlineMembers = members.filter((m) => m.status !== 'online');

  const renderMember = (member: (typeof members)[0]) => {
    const isLocal = member.userId === identity?.userId;
    const avatarColor = (isLocal && identity?.avatarColor) || colorFor(member.userId);
    const isSpeakingMember = isLocal
      ? audioState === UserAudioState.SPEAKING
      : Object.values(channelParticipants).some((list) =>
          list.some(
            (p) => p.userId === member.userId && computeAudioState(p) === UserAudioState.SPEAKING,
          ),
        );

    return (
      <div
        key={member.userId}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({
            user: {
              userId: member.userId,
              displayName: member.displayName,
              avatarColor,
              role: member.role,
              isLocal,
            },
            position: { x: e.clientX, y: e.clientY },
          });
        }}
        className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-card"
      >
        <div className="relative">
          <Avatar
            id={member.userId}
            name={member.displayName}
            color={avatarColor}
            size={32}
            isSpeaking={isSpeakingMember}
          />
          <span
            className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-[3px] ring-panel ${
              member.status === 'online' ? 'bg-emerald-500' : 'bg-fg-faint'
            }`}
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1">
            <span
              className={`truncate text-xs font-medium ${
                isSpeakingMember
                  ? 'text-emerald-300 font-semibold'
                  : member.status === 'online'
                    ? 'text-fg'
                    : 'text-fg-faint'
              }`}
            >
              {member.displayName}
            </span>
            {member.role === 'owner' && (
              <span title="Sunucu Sahibi">
                <Crown className="h-3.5 w-3.5 text-amber-400 flex-shrink-0" />
              </span>
            )}
            {member.role === 'admin' && (
              <span title="Yönetici">
                <Shield className="h-3.5 w-3.5 text-accent-soft flex-shrink-0" />
              </span>
            )}
          </div>
        </div>

        {!isLocal && (
          <button
            onClick={() => {
              useDmStore.getState().setActivePeer({
                peerId: member.userId,
                peerName: member.displayName,
                peerColor: avatarColor,
              });
              useChatStore.getState().setActiveGroup(null);
              useChatStore.getState().setActiveChannel(null);
              useChatStore.setState({ activeGroupMeta: null });
            }}
            className="rounded p-1 text-fg-faint hover:text-accent-soft hover:bg-raised transition"
            title="Mesaj Gönder"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="panel flex max-h-full w-60 shrink-0 select-none flex-col">
      <div className="panel-header">
        <h2 className="panel-title">Üyeler</h2>
        <span className="text-xs text-fg-mute">{members.length}</span>
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto p-3">
        {onlineMembers.length > 0 && (
          <div className="mb-4 last:mb-0">
            <div className="section-label mb-1 px-2">Çevrimiçi — {onlineMembers.length}</div>
            <div className="space-y-0.5">{onlineMembers.map(renderMember)}</div>
          </div>
        )}

        {offlineMembers.length > 0 && (
          <div>
            <div className="section-label mb-1 px-2">Çevrimdışı — {offlineMembers.length}</div>
            <div className="space-y-0.5">{offlineMembers.map(renderMember)}</div>
          </div>
        )}
      </div>

      {contextMenu && (
        <UserContextMenu
          user={contextMenu.user}
          position={contextMenu.position}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
