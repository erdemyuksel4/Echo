import React, { useEffect } from 'react';
import { useChatStore } from '../../stores/useChatStore';
import { useChatWindowStore } from '../../stores/useChatWindowStore';
import { useDmStore } from '../../stores/useDmStore';
import { ChatArea } from '../ChatArea';
import { DmChatArea } from '../DmChatArea';
import { EmptyPanel } from './EmptyPanel';

/** The selected conversation in the detached chat window. */
export const ConversationPanel: React.FC = () => {
  const { conversationId, setConversation } = useChatWindowStore();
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
    setConversation(shownId);
    if (!shownId) return;
    if (peer) useDmStore.getState().clearUnread(shownId);
    else useChatStore.getState().markChannelRead(shownId);
  }, [shownId, setConversation]);

  useEffect(() => () => setConversation(null), [setConversation]);

  if (peer) return <DmChatArea peer={peer} />;
  if (channel) return <ChatArea channelId={channel.id} />;
  return <EmptyPanel id="chat" text="Bir kanal veya kişi seç, sohbet burada açılır." />;
};
