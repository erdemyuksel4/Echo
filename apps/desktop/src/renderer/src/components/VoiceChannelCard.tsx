import React from 'react';
import { MicOff, Radio, Video, Volume2, VolumeX } from 'lucide-react';
import { computeAudioState, UserAudioState, type Channel } from '@echo/shared';
import { webrtcService } from '../services/webrtc';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { Avatar } from './ui/Avatar';
import { colorFor } from './ui/colors';
import type { ContextMenuUser } from './UserContextMenu';

interface VoiceChannelCardProps {
  channel: Channel;
  onUserContextMenu: (user: ContextMenuUser, position: { x: number; y: number }) => void;
}

export const VoiceChannelCard: React.FC<VoiceChannelCardProps> = ({
  channel,
  onUserContextMenu,
}) => {
  const identity = useAuthStore((s) => s.identity);
  const { activeGroupMeta, activeChannelId, setActiveChannel } = useChatStore();
  const { currentChannelId, channelParticipants, audioState } = useVoiceStore();
  const { activeShares, watchStream } = useScreenShareStore();

  const isJoined = currentChannelId === channel.id;
  const participants = channelParticipants[channel.id] ?? [];

  const handleOpen = (): void => {
    if (!isJoined && activeGroupMeta) {
      void webrtcService.join(activeGroupMeta.id, activeGroupMeta.name, channel.id, channel.name);
    }
    setActiveChannel(channel.id);
  };

  return (
    <div
      className={`rounded-xl bg-card p-1.5 ${
        activeChannelId === channel.id ? 'ring-2 ring-inset ring-accent-hi' : ''
      }`}
    >
      <div className="flex items-center gap-1">
        <button
          onClick={handleOpen}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-xs font-semibold text-white transition-colors hover:bg-raised"
        >
          <Volume2
            className={`h-4 w-4 shrink-0 ${isJoined ? 'text-emerald-400' : 'text-fg-mute'}`}
          />
          <span className="truncate">{channel.name}</span>
          {participants.length > 0 && (
            <span className="ml-auto text-[12px] font-medium text-fg-mute">
              {participants.length}/10
            </span>
          )}
        </button>
        {!isJoined && (
          <button
            onClick={handleOpen}
            aria-label={`${channel.name} kanalına katıl`}
            className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-accent-hi"
          >
            Katıl
          </button>
        )}
      </div>

      {participants.length > 0 && (
        <div className="space-y-0.5 pt-1">
          {participants.map((p) => {
                        const isLocal = p.userId === identity?.userId;
                        const pAudioState = isLocal
                          ? audioState
                          : computeAudioState({ muted: p.muted, deafened: p.deafened, speaking: p.speaking });
                        const speaking = pAudioState === UserAudioState.SPEAKING;
                        const muted = pAudioState === UserAudioState.MUTED;
                        const deafened = pAudioState === UserAudioState.DEAFENED;

                        return (
                          <div
                            key={p.userId}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onUserContextMenu(
                                {
                                  userId: p.userId,
                                  displayName: p.displayName,
                                  avatarColor: colorFor(p.userId),
                                  isLocal,
                                },
                                { x: e.clientX, y: e.clientY },
                              );
                            }}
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
                            <span
                              className={`truncate text-xs ${
                                speaking ? 'text-emerald-300 font-semibold' : 'text-fg-soft'
                              }`}
                            >
                              {p.displayName} {isLocal && '(Sen)'}
                            </span>
                            {p.isBot && (
                              <span className="shrink-0 rounded-full bg-accent px-1 py-0.5 text-[10px] font-semibold text-white">
                                BOT
                              </span>
                            )}

                            {activeShares.some(
                              (s) => s.channelId === channel.id && s.userId === p.userId,
                            ) && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveChannel(channel.id);
                                  if (!isLocal) {
                                    void watchStream(p.userId, p.displayName, channel.id);
                                  }
                                }}
                                className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition shadow-sm ${
                                  isLocal
                                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 cursor-default'
                                    : 'bg-rose-600 text-white hover:bg-rose-500 animate-pulse cursor-pointer'
                                }`}
                                title={isLocal ? 'Ekranını paylaşıyorsun' : 'Yayını İzle'}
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
