import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { HostWindowContext, useHostWindow } from '../hooks/useHostWindow';
import { attachChat, detachChat, handleChatWindowKeyDown } from '../services/chatWindow';
import { useChatStore } from '../stores/useChatStore';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import { useDmStore } from '../stores/useDmStore';
import { ChatArea } from './ChatArea';
import { DmChatArea } from './DmChatArea';

/**
 * A faint bar along the top edge of the chat. Double-click detaches it, or puts it back.
 * It must come after the header: a later no-drag area cuts a hole in the header's drag area.
 */
export const ChatDockStrip: React.FC = () => {
  const isDetached = useHostWindow() !== window;
  const toggle = isDetached ? attachChat : detachChat;
  const label = isDetached
    ? 'Yerine takmak için çift tıkla'
    : 'Ayrı pencereye almak için çift tıkla';
  return (
    <button
      type="button"
      title={label}
      aria-label={isDetached ? 'Sohbeti yerine tak' : 'Sohbeti ayrı pencereye al'}
      className={`chat-dock-strip absolute inset-x-0 top-0 z-20 cursor-default bg-white/5 transition-colors hover:bg-white/15 ${
        // The window's resize edge covers the first few pixels, so the bar is taller there.
        isDetached ? 'h-4' : 'h-2.5'
      }`}
      onDoubleClick={toggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter') toggle();
      }}
    />
  );
};

export const ChatWindowClose: React.FC = () => (
  <button
    type="button"
    className="icon-button"
    title="Pencereyi kapat, panele geri al"
    aria-label="Pencereyi kapat, panele geri al"
    onClick={attachChat}
  >
    <X className="h-[18px] w-[18px]" />
  </button>
);

const EmptyConversation: React.FC = () => (
  <div className="relative flex h-full flex-col">
    <div className="panel-header">
      <h1 className="panel-title">Sohbet</h1>
      <ChatWindowClose />
    </div>
    <ChatDockStrip />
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
