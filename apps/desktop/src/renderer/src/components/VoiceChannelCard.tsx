import React from 'react';
import { MicOff, Radio, Video, Volume2, VolumeX } from 'lucide-react';
import {
  computeAudioState,
  shownParticipants,
  UserAudioState,
  type Channel,
  type GroupMeta,
} from '@echo/shared';
import { webrtcService } from '../services/webrtc';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { CallTime } from './CallTime';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';
import { colorFor } from './ui/colors';
import { voiceChannelItems } from '../services/menus/voiceMenus';
import { openProfile, openUserMenu } from '../services/menus/userMenu';
import { openVoiceChannel } from '../services/views';
import { openMenu } from '../stores/useMenuStore';

interface VoiceChannelCardProps {
  channel: Channel;
  group: GroupMeta;
  canManage: boolean;
}

export const VoiceChannelCard: React.FC<VoiceChannelCardProps> = ({
  channel,
  group,
  canManage,
}) => {
  const identity = useAuthStore((s) => s.identity);
  const activeChannelId = useChatStore((s) => s.activeChannelId);
  const { currentChannelId, channelParticipants, audioState } = useVoiceStore();
  const { activeShares, watchStream } = useScreenShareStore();

  const isJoined = currentChannelId === channel.id;
  const participants = shownParticipants(channelParticipants[channel.id]);

  const handleOpen = (): void => {
    if (!isJoined) void webrtcService.join(group.id, group.name, channel.id, channel.name);
    openVoiceChannel(channel.id);
  };

  return (
    <div
      onContextMenu={(e) => openMenu(e, channel.name, voiceChannelItems(channel, group, canManage))}
      className={`rounded-xl bg-card p-1.5 ${
        activeChannelId === channel.id ? 'ring-2 ring-inset ring-accent-hi' : ''
      }`}
    >
      <div className="flex items-center gap-1">
        <button
          data-pick
          onClick={handleOpen}
          aria-label={isJoined ? undefined : `${channel.name} kanalına katıl`}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-xs font-semibold text-white transition-colors hover:bg-raised"
        >
          <Volume2
            className={`h-4 w-4 shrink-0 ${isJoined ? 'text-emerald-400' : 'text-fg-mute'}`}
          />
          <span className="truncate">{channel.name}</span>
          {participants.length > 0 && (
            <span className="ml-auto flex shrink-0 items-center gap-2 text-[12px] font-medium text-fg-mute">
              <CallTime channelId={channel.id} />
              {participants.length}/10
            </span>
          )}
        </button>
      </div>

      {participants.length > 0 && (
        <div className="space-y-0.5 pt-1">
          {participants.map((p) => {
            const isLocal = p.userId === identity?.userId;
            const pAudioState = isLocal && !p.playingSound ? audioState : computeAudioState(p);
            const speaking = isJoined && pAudioState === UserAudioState.SPEAKING;
            const muted = pAudioState === UserAudioState.MUTED;
            const deafened = pAudioState === UserAudioState.DEAFENED;

            const { userId, displayName } = p;
            const user = { userId, displayName, avatarColor: colorFor(userId) };
            return (
              <div
                key={p.userId}
                onClick={(e) => openProfile(e, user)}
                onContextMenu={(e) => openUserMenu(e, user)}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-xs text-fg-soft transition-colors hover:bg-raised"
              >
                <Avatar
                  id={p.userId}
                  name={p.displayName}
                  size={26}
                  isBot={p.isBot}
                  color={isLocal ? identity?.avatarColor : undefined}
                  isSpeaking={speaking}
                />
                <UserName userId={p.userId} className="truncate text-xs font-semibold">
                  {p.displayName} {isLocal && '(Sen)'}
                </UserName>
                {p.isBot && (
                  <span className="shrink-0 rounded-full bg-accent px-1 py-0.5 text-[10px] font-semibold text-white">
                    BOT
                  </span>
                )}

                {activeShares.some((s) => s.channelId === channel.id && s.userId === p.userId) && (
                  <button
                    disabled={!isJoined}
                    onClick={(e) => {
                      e.stopPropagation();
                      openVoiceChannel(channel.id);
                      if (!isLocal) {
                        void watchStream(p.userId, p.displayName, channel.id);
                      }
                    }}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition shadow-sm ${
                      isLocal || !isJoined
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 cursor-default'
                        : 'bg-rose-600 text-white hover:bg-rose-500 animate-pulse cursor-pointer'
                    }`}
                    title={
                      isLocal
                        ? 'Ekranını paylaşıyorsun'
                        : isJoined
                          ? 'Yayını İzle'
                          : 'İzlemek için kanala katıl'
                    }
                  >
                    <Radio className="h-2.5 w-2.5" />
                    <span>CANLI</span>
                  </button>
                )}

                <div className="ml-auto flex items-center gap-1">
                  {p.camera && (
                    <span title="Kamera açık">
                      <Video className="h-3 w-3 text-emerald-400" />
                    </span>
                  )}
                  {muted && (
                    <span title="Mikrofon kapalı">
                      <MicOff className="h-3 w-3 text-rose-400" />
                    </span>
                  )}
                  {deafened && (
                    <span title="Kulaklık kapalı">
                      <VolumeX className="h-3 w-3 text-rose-400" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
