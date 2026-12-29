import React, { useRef, useState } from 'react';
import { BellOff, ChevronDown, Hash, Plus } from 'lucide-react';
import { useChatStore } from '../stores/useChatStore';
import { useCan } from '../services/permissions';
import { useGroupSettings } from '../stores/useGroupSettingsStore';
import { useMuteStore } from '../stores/useMuteStore';
import { openMenu } from '../stores/useMenuStore';
import { useHostWindow } from '../hooks/useHostWindow';
import { groupItems, textChannelItems } from '../services/menus/conversationMenus';
import { revealChat } from '../services/panelWindows';
import { wsService } from '../services/websocket';
import { DmList } from './DmList';
import { UserCard } from './UserCard';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { VoiceChannelCard } from './VoiceChannelCard';
import { MemberListToggle } from './MemberListToggle';
import { VoicePanel } from './VoicePanel';
import { CompactChannels } from './panels/CompactChannels';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useOutsideClose } from '../hooks/useOutsideClose';
import { useIsCompact } from '../hooks/usePanelForm';

const FullChannelList: React.FC = () => {
  const {
    activeGroupId,
    activeGroupMeta,
    channels,
    activeChannelId,
    setActiveChannel,
    unreadCounts,
  } = useChatStore();

  const hostWindow = useHostWindow();
  const mutedIds = useMuteStore((state) => state.mutedIds);
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<'text' | 'voice'>('text');

  const addFormRef = useRef<HTMLDivElement | null>(null);
  const closeAddChannel = (): void => setShowAddChannel(false);
  useEscapeClose(showAddChannel, closeAddChannel);
  useOutsideClose(addFormRef, showAddChannel, closeAddChannel);

  const canManage = useCan(activeGroupId, 'manageChannels');
  const addChannel = canManage ? () => setShowAddChannel(true) : undefined;
  const { description } = useGroupSettings(activeGroupId);

  if (!activeGroupId) {
    return (
      <div
        data-empty
        className="channel-column flex max-h-full w-64 shrink-0 select-none flex-col gap-3"
      >
        <DmList />
        <VoicePanel />
        <UserCard />
      </div>
    );
  }

  const handleCreateChannel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    wsService.createChannel(newChannelName, newChannelType);
    setNewChannelName('');
    setShowAddChannel(false);
  };

  const textChannels = channels.filter((c) => c.type === 'text');
  const voiceChannels = channels.filter((c) => c.type === 'voice');

  if (!activeGroupMeta) {
    return (
      <div
        data-empty
        className="channel-column flex max-h-full w-64 shrink-0 select-none flex-col gap-3"
      >
        <div className="panel relative">
          <PanelDockStrip id="channels" />
          <div className="panel-header">
            <div className="h-4 w-28 animate-pulse rounded-full bg-card" />
          </div>
          <div className="space-y-2 p-3">
            <div className="h-9 rounded-xl bg-card" />
            <div className="h-9 rounded-xl bg-card" />
          </div>
        </div>
        <VoicePanel />
        <UserCard />
      </div>
    );
  }

  return (
    <div
      data-empty
      className="channel-column flex max-h-full w-64 shrink-0 select-none flex-col gap-3"
    >
      <div className="panel relative flex min-h-0 flex-col">
        <PanelDockStrip id="channels" />
        <div
          onContextMenu={(e) =>
            openMenu(e, activeGroupMeta.name, groupItems(activeGroupMeta, hostWindow, addChannel))
          }
        >
          <div className="panel-header !px-3">
            {/* Group dropdown trigger */}
            <button
              type="button"
              aria-haspopup="menu"
              onClick={(e) =>
                openMenu(
                  e,
                  activeGroupMeta.name,
                  groupItems(activeGroupMeta, hostWindow, addChannel),
                )
              }
              className="flex items-center gap-1.5 min-w-0 flex-1 px-1.5 py-1.5 rounded-md hover:bg-raised transition text-left"
            >
              <h1 className="panel-title" title={activeGroupMeta.name}>
                {activeGroupMeta.name}
              </h1>
              <ChevronDown className="h-4 w-4 shrink-0 text-fg-mute" />
            </button>

            <MemberListToggle />
          </div>
          {description && (
            <p className="line-clamp-2 px-4 pb-3 text-xs text-fg-mute" title={description}>
              {description}
            </p>
          )}
        </div>

        {/* Channels List */}
        <div className="min-h-0 flex-auto overflow-y-auto bg-panel px-2 py-3 space-y-4">
          {/* Add Channel Modal Form */}
          {showAddChannel && (
            <div ref={addFormRef} className="rounded-lg bg-ink p-2.5 border border-line shadow-md">
              <form onSubmit={handleCreateChannel} className="space-y-2">
                <div className="flex items-center justify-between text-[12px] font-semibold text-fg-soft">
                  <span>Yeni Kanal Ekle</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNewChannelType('text')}
                    className={`flex-1 rounded py-1 text-[12px] font-medium transition ${
                      newChannelType === 'text'
                        ? 'bg-accent text-white'
                        : 'bg-raised text-fg-mute hover:text-white'
                    }`}
                  >
                    # Metin
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewChannelType('voice')}
                    className={`flex-1 rounded py-1 text-[12px] font-medium transition ${
                      newChannelType === 'voice'
                        ? 'bg-accent text-white'
                        : 'bg-raised text-fg-mute hover:text-white'
                    }`}
                  >
                    🔊 Sesli
                  </button>
                </div>
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder={newChannelType === 'text' ? 'kanal-adı' : 'Ses Kanalı Adı'}
                  className="w-full rounded bg-panel px-2 py-1 text-xs text-white placeholder-fg-faint border border-line focus:outline-none focus:border-accent"
                  autoFocus
                />
                <button
                  type="submit"
                  className="w-full rounded bg-accent py-1 text-xs font-semibold text-white hover:bg-accent-hi transition"
                >
                  Oluştur
                </button>
              </form>
            </div>
          )}

          {/* Text Channels */}
          <div>
            <div className="section-label flex items-center justify-between px-2">
              <span>Metin kanalları</span>
              <button
                onClick={() => {
                  setNewChannelType('text');
                  setShowAddChannel(true);
                }}
                className="text-fg-mute hover:text-white"
                title="Metin Kanalı Ekle"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-1 space-y-0.5">
              {textChannels.map((channel) => {
                const isActive = activeChannelId === channel.id;
                const unread = unreadCounts[channel.id] ?? 0;

                return (
                  <button
                    key={channel.id}
                    data-pick
                    onClick={() => {
                      setActiveChannel(channel.id);
                      wsService.fetchHistory(channel.id);
                      revealChat();
                    }}
                    onContextMenu={(e) =>
                      openMenu(e, `#${channel.name}`, textChannelItems(channel, canManage))
                    }
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-card text-white'
                        : 'text-fg-mute hover:bg-card hover:text-white'
                    }`}
                  >
                    <Hash className="h-4 w-4 text-fg-mute flex-shrink-0" />
                    <span className="truncate">{channel.name}</span>
                    {mutedIds.includes(channel.id) && (
                      <BellOff className="h-3.5 w-3.5 shrink-0 text-fg-faint" />
                    )}
                    {unread > 0 && !isActive && (
                      <span className="count-badge ml-auto">{unread}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Channels */}
          <div>
            <div className="section-label flex items-center justify-between px-2">
              <span>Ses kanalları</span>
              <button
                onClick={() => {
                  setNewChannelType('voice');
                  setShowAddChannel(true);
                }}
                className="text-fg-mute hover:text-white"
                title="Ses Kanalı Ekle"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-1 space-y-1">
              {voiceChannels.map((channel) => (
                <VoiceChannelCard
                  key={channel.id}
                  channel={channel}
                  group={activeGroupMeta}
                  canManage={canManage}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <VoicePanel />
      <UserCard />
    </div>
  );
};

export const ChannelList: React.FC = () =>
  useIsCompact('channels') ? <CompactChannels full={<FullChannelList />} /> : <FullChannelList />;
