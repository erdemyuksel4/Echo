import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, PictureInPicture2, X } from 'lucide-react';
import { HostWindowContext, useHostWindow } from '../hooks/useHostWindow';
import { attachChat, detachChat, handleChatWindowKeyDown } from '../services/chatWindow';
import { useChatStore } from '../stores/useChatStore';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import { useDmStore } from '../stores/useDmStore';
import { ChatArea } from './ChatArea';
import { DmChatArea } from './DmChatArea';
import { MemberListToggle } from './MemberListToggle';

/** Header button that moves the chat to its own window, or back to the panels. */
export const ChatWindowToggle: React.FC = () => {
  const isDetached = useHostWindow() !== window;
  const label = isDetached ? 'Pencereyi kapat, panele geri al' : 'Ayrı pencerede aç';
  return (
    <button
      type="button"
      className="icon-button"
      title={label}
      aria-label={label}
      onClick={isDetached ? attachChat : detachChat}
    >
      {isDetached ? (
        <X className="h-[18px] w-[18px]" />
      ) : (
        <PictureInPicture2 className="h-[18px] w-[18px]" />
      )}
    </button>
  );
};

/** Stands where the chat panel was, so a chat window left on another screen can be recalled. */
export const DetachedChatCard: React.FC = () => (
  <div className="panel flex shrink-0 select-none items-center gap-3 p-3">
    <MessageSquare className="ml-2 h-[18px] w-[18px] shrink-0 text-accent-soft" />
    <span className="text-xs font-semibold text-fg-soft">Sohbet ayrı pencerede</span>
    <button type="button" className="pill-quiet" onClick={attachChat}>
      Geri al
    </button>
    <MemberListToggle />
  </div>
);

const EmptyConversation: React.FC = () => (
  <div className="flex h-full flex-col">
    <div className="panel-header">
      <h1 className="panel-title">Sohbet</h1>
      <ChatWindowToggle />
    </div>
    <p className="m-auto p-6 text-center text-xs text-fg-mute">
      Echo&apos;dan bir kanal veya kişi seç, sohbet burada açılır.
    </p>
  </div>
);

/** Draws the selected conversation into the detached window. */
export const ChatWindow: React.FC = () => {
  const { host, conversationId, setConversation } = useChatWindowStore();
  const { activeGroupId, activeChannelId, channels } = useChatStore();
  const activePeer = useDmStore((s) => s.activePeer);

  const peer = activeGroupId ? null : activePeer;
  // A voice channel has no messages, so the window keeps the text channel it was showing.
  const textChannels = channels.filter((c) => c.type === 'text');
  const channel = activeGroupId
    ? (textChannels.find((c) => c.id === activeChannelId) ??
      textChannels.find((c) => c.id === conversationId) ??
      textChannels[0])
    : undefined;
  const shownId = peer?.peerId ?? channel?.id ?? null;

  useEffect(() => {
    if (!host) return;
    setConversation(shownId);
    if (!shownId) return;
    if (peer) {
      useDmStore.getState().clearUnread(shownId);
    } else {
      useChatStore.setState((state) => ({
        unreadCounts: { ...state.unreadCounts, [shownId]: 0 },
      }));
    }
  }, [host, shownId, setConversation]);

  useEffect(() => {
    if (!host) return;
    // On the document: listeners on a window opened just now are dropped while it loads.
    const { document: hostDocument } = host;
    hostDocument.addEventListener('keydown', handleChatWindowKeyDown);
    return () => hostDocument.removeEventListener('keydown', handleChatWindowKeyDown);
  }, [host]);

  if (!host) return null;
  return createPortal(
    <HostWindowContext.Provider value={host}>
      {peer ? (
        <DmChatArea peer={peer} />
      ) : channel ? (
        <ChatArea channelId={channel.id} />
      ) : (
        <EmptyConversation />
      )}
    </HostWindowContext.Provider>,
    host.document.body,
  );
};
