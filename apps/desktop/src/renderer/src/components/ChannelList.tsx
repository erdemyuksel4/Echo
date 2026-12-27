import React, { useState } from 'react';
import { Hash, Plus, Share2, Check, ChevronDown, Trash2, LogOut } from 'lucide-react';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { wsService } from '../services/websocket';
import { SERVER_HTTP_URL } from '../config';
import { DeleteGroupModal } from './DeleteGroupModal';
import { DmList } from './DmList';
import { UserCard } from './UserCard';
import { UserContextMenu, type ContextMenuUser } from './UserContextMenu';
import { VoiceChannelCard } from './VoiceChannelCard';
import { VoicePanel } from './VoicePanel';

export const ChannelList: React.FC = () => {
  const { identity } = useAuthStore();
  const {
    activeGroupId,
    activeGroupMeta,
    channels,
    activeChannelId,
    setActiveChannel,
    defaultInviteCode,
    unreadCounts,
  } = useChatStore();

  const [userContextMenu, setUserContextMenu] = useState<{
    user: ContextMenuUser;
    position: { x: number; y: number };
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<'text' | 'voice'>('text');
  const [showGroupMenu, setShowGroupMenu] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const isOwner = activeGroupMeta ? identity?.userId === activeGroupMeta.ownerId : false;
  useEscapeClose(showGroupMenu, () => setShowGroupMenu(false));

  if (!activeGroupId) {
    return (
      <div className="flex max-h-full w-64 shrink-0 select-none flex-col gap-3">
        <DmList />
        <VoicePanel />
        <UserCard />
      </div>
    );
  }

  const handleCopyInvite = async () => {
    let code = defaultInviteCode;
    if (!code && activeGroupMeta?.id) {
      try {
        const { getSignedAuthHeaders } = await import('../services/signedFetch');
        const headers = await getSignedAuthHeaders(`invite:${activeGroupMeta.id.toLowerCase()}`);
        const res = await fetch(`${SERVER_HTTP_URL}/api/groups/${activeGroupMeta.id}/invite`, {
          headers,
        });
        if (res.ok) {
          const data = (await res.json()) as { inviteCode?: string };
          if (data.inviteCode) {
            code = data.inviteCode;
            useChatStore.getState().setDefaultInviteCode(code);
          }
        }
      } catch {
        // ignore
      }
    }

    if (!code && activeGroupMeta?.id) {
      code = `ECHO-${activeGroupMeta.id.toLowerCase()}`;
    }

    if (!code) return;

    let success = false;
    if (window.echoApi?.copyToClipboard) {
      try {
        success = await window.echoApi.copyToClipboard(code);
      } catch (err) {
        console.warn('Native clipboard copy failed:', err);
      }
    }

    if (!success) {
      try {
        await navigator.clipboard.writeText(code);
        success = true;
      } catch (err) {
        console.warn('navigator.clipboard failed:', err);
        const textArea = document.createElement('textarea');
        textArea.value = code;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
          success = document.execCommand('copy');
        } catch (_e) {
          void _e;
        }
        document.body.removeChild(textArea);
      }
    }

    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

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
      <div className="flex max-h-full w-64 shrink-0 select-none flex-col gap-3">
        <div className="panel">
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
    <div className="flex max-h-full w-64 shrink-0 select-none flex-col gap-3">
      <div className="panel z-10 flex min-h-0 flex-col !overflow-visible">
        {/* Group Header */}
        <div className="relative">
          <div className="panel-header rounded-t-3xl !px-3">
            {/* Group dropdown trigger */}
            <button
              type="button"
              onClick={() => setShowGroupMenu((prev) => !prev)}
              className="flex items-center gap-1.5 min-w-0 flex-1 px-1.5 py-1.5 rounded-md hover:bg-raised transition text-left"
            >
              <h1 className="panel-title" title={activeGroupMeta.name}>
                {activeGroupMeta.name}
              </h1>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-fg-mute transition-transform duration-150 ${
                  showGroupMenu ? 'rotate-180 text-white' : ''
                }`}
              />
            </button>

            {/* Dedicated Invite Button */}
            <button
              type="button"
              onClick={handleCopyInvite}
              className={`icon-button ${copied ? '!text-emerald-400' : ''}`}
              title={
                defaultInviteCode
                  ? `Davet Kodunu Kopyala (${defaultInviteCode})`
                  : 'Davet Kodunu Kopyala'
              }
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Group Dropdown Menu */}
          {showGroupMenu && (
            <div className="absolute left-2 right-2 top-[60px] z-40 rounded-2xl bg-ink p-2 shadow-panel space-y-1.5">
              {/* Invite code visual box */}
              <div className="rounded-md bg-panel p-2 border border-line">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold text-fg-mute">Grup Davet Kodu</span>
                  {copied && (
                    <span className="text-[11px] text-emerald-400 font-medium">Kopyalandı!</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 truncate rounded bg-ink px-2 py-1 font-mono text-xs text-accent-soft border border-line select-all">
                    {defaultInviteCode || `ECHO-${activeGroupMeta.id.toLowerCase()}`}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-hi transition shadow"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : 'Kopyala'}
                  </button>
                </div>
              </div>

              <div className="h-px bg-card my-1" />

              <button
                type="button"
                onClick={() => {
                  setShowGroupMenu(false);
                  setShowAddChannel(true);
                }}
                className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-xs text-fg-soft hover:bg-raised transition"
              >
                <span>Kanal Ekle</span>
                <Plus className="h-3.5 w-3.5 text-fg-mute" />
              </button>
              <div className="h-px bg-card my-1" />
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupMenu(false);
                    setShowDeleteModal(true);
                  }}
                  className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-xs text-rose-400 hover:bg-rose-500/20 transition font-medium"
                >
                  <span>Grubu Sil</span>
                  <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupMenu(false);
                    setShowDeleteModal(true);
                  }}
                  className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-xs text-amber-400 hover:bg-amber-500/20 transition font-medium"
                >
                  <span>Gruptan Ayrıl</span>
                  <LogOut className="h-3.5 w-3.5 text-amber-400" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Channels List */}
        <div className="min-h-0 flex-auto overflow-y-auto px-2 py-3 space-y-4">
          {/* Add Channel Modal Form */}
          {showAddChannel && (
            <div className="rounded-lg bg-ink p-2.5 border border-line shadow-md">
              <form onSubmit={handleCreateChannel} className="space-y-2">
                <div className="flex items-center justify-between text-[12px] font-semibold text-fg-soft">
                  <span>Yeni Kanal Ekle</span>
                  <button
                    type="button"
                    onClick={() => setShowAddChannel(false)}
                    className="text-fg-faint hover:text-fg-soft"
                  >
                    ✕
                  </button>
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
                    onClick={() => {
                      setActiveChannel(channel.id);
                      wsService.fetchHistory(channel.id);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-card text-white'
                        : 'text-fg-mute hover:bg-card hover:text-white'
                    }`}
                  >
                    <Hash className="h-4 w-4 text-fg-mute flex-shrink-0" />
                    <span className="truncate">{channel.name}</span>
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
                  onUserContextMenu={(user, position) => setUserContextMenu({ user, position })}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <VoicePanel />
      <UserCard />

      {activeGroupMeta && (
        <DeleteGroupModal
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          groupId={activeGroupMeta.id}
          groupName={activeGroupMeta.name}
          isOwner={isOwner}
        />
      )}

      {userContextMenu && (
        <UserContextMenu
          user={userContextMenu.user}
          position={userContextMenu.position}
          onClose={() => setUserContextMenu(null)}
        />
      )}
    </div>
  );
};
