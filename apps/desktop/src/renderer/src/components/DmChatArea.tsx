import React, { useEffect, useRef } from 'react';
import { Send } from 'lucide-react';
import type { DmMessage } from '@echo/shared';
import { useDmStore, type ActivePeer } from '../stores/useDmStore';
import { directMessageTextItems } from '../services/menus/conversationMenus';
import { openProfile } from '../services/menus/userMenu';
import { openMenu } from '../stores/useMenuStore';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';
import { useAuthStore } from '../stores/useAuthStore';
import { dmWebSocketService } from '../services/dmWebsocket';
import { useHostWindow } from '../hooks/useHostWindow';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import {
  DayLine,
  isTooLong,
  JumpToLatest,
  LengthCounter,
  NewMessagesLine,
  OlderMessages,
} from './ConversationParts';
import { PlainMark } from './PlainMark';
import { formatMessageTime, startsNewDay } from '../services/messageDates';
import { serverNow } from '../services/serverClock';
import { PendingMessages } from './PendingMessages';
import { messageJoins } from '../services/messageGroups';
import { MessageText } from './MessageText';
import { countOnlyEmojis } from '../services/emojis';
import { EmojiSuggestionList } from './EmojiSuggestionList';
import { useEmojiSuggestions } from '../hooks/useEmojiSuggestions';
import { MessageTools } from './MessageTools';
import { formatSelection } from './FormatMenu';
import { formatOfKey } from '../services/textFormat';
import { useConversationTimeline } from '../hooks/useConversationTimeline';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { TransferButton } from './files/TransferButton';

const NO_MESSAGES: DmMessage[] = [];

interface DmChatAreaProps {
  peer: ActivePeer;
}

function bubbleStyle(text: string, isMe: boolean): string {
  if (countOnlyEmojis(text) > 0) return '';
  return `px-4 py-2.5 ${
    isMe
      ? 'bg-accent text-white rounded-tr-none group-hover:bg-accent-hi'
      : 'bg-card rounded-tl-none group-hover:bg-raised-hi'
  }`;
}

export const DmChatArea: React.FC<DmChatAreaProps> = ({ peer }) => {
  const { identity } = useAuthStore();
  const { messages, hasMoreHistory, historyVersions } = useDmStore();
  const isDetached = useHostWindow() !== window;
  const content = useChatWindowStore((s) => s.drafts[peer.peerId] ?? '');
  const setDraft = useChatWindowStore((s) => s.setDraft);
  const setContent = (text: string): void => setDraft(peer.peerId, text);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const emojiSuggestions = useEmojiSuggestions(inputRef, setContent);
  const peerMessages = messages[peer.peerId] ?? NO_MESSAGES;

  // Fetch history on peer change
  useEffect(() => {
    dmWebSocketService.fetchHistory(peer.peerId);
  }, [peer.peerId]);

  // Mark read, but not while the panels are closed: nobody has seen it then
  const isOnScreen = useOverlayStore((s) => s.mode === 'open') || isDetached;
  useEffect(() => {
    if (isOnScreen && peerMessages.length > 0) {
      const lastMsg = peerMessages[peerMessages.length - 1]!;
      dmWebSocketService.markRead(peer.peerId, lastMsg.id);
    }
  }, [peer.peerId, peerMessages.length, isOnScreen]);

  const timeline = useConversationTimeline({
    conversationId: peer.peerId,
    messages: peerMessages,
    historyVersion: historyVersions[peer.peerId] ?? 0,
    hasMoreOnServer: hasMoreHistory[peer.peerId] ?? false,
    isOwn: (message) => message.fromUserId === identity?.userId,
    fetchOlder: (beforeId) => dmWebSocketService.fetchHistory(peer.peerId, beforeId),
  });

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!content.trim() || isTooLong(content)) return;

    dmWebSocketService.sendDm(peer.peerId, content.trim());
    setContent('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const format = formatOfKey(e);
    if (format) {
      e.preventDefault();
      formatSelection(e.currentTarget, format, setContent);
      return;
    }
    if (emojiSuggestions.handleKey(e)) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      className={`panel relative flex min-w-0 flex-1 flex-col ${
        isDetached ? 'h-full' : 'max-h-full min-h-[300px]'
      }`}
    >
      {/* Header */}
      <div className="panel-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={`${peer.peerName} profilini göster`}
            className="rounded-full"
            onClick={(e) =>
              openProfile(e, {
                userId: peer.peerId,
                displayName: peer.peerName,
                avatarColor: peer.peerColor,
              })
            }
          >
            <Avatar id={peer.peerId} name={peer.peerName} color={peer.peerColor} size={38} />
          </button>
          <div>
            <div className="text-base font-semibold leading-5">
              <UserName userId={peer.peerId}>{peer.peerName}</UserName>
            </div>
            <div className="text-[11px] text-fg-mute flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Direkt Mesajlaşma</span>
            </div>
          </div>
        </div>
        <TransferButton />
      </div>
      <PanelDockStrip id="chat" />

      {/* Messages */}
      <div
        ref={timeline.listRef}
        onScroll={timeline.handleScroll}
        className="min-h-0 flex-auto overflow-y-auto bg-panel p-4 [overflow-anchor:none]"
      >
        <div ref={timeline.contentRef} className="space-y-4">
          {timeline.hasOlder && (
            <OlderMessages
              isLoading={timeline.isLoadingOlder}
              isListEmpty={timeline.visibleMessages.length === 0}
              onLoad={timeline.loadOlder}
            />
          )}
          {peerMessages.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-center text-fg-faint">
              <Avatar
                id={peer.peerId}
                name={peer.peerName}
                color={peer.peerColor}
                size={64}
                className="mb-3"
              />
              <h3 className="text-base font-semibold text-white mb-1">
                {peer.peerName} ile konuşmanın başlangıcı
              </h3>
              <p className="text-xs max-w-xs text-fg-mute">
                İlk mesajı sen gönder. Yazışabilmeniz için ortak bir grubunuz olmalı.
              </p>
            </div>
          ) : (
            timeline.visibleMessages.map((msg, index) => {
              const joins = messageJoins(
                timeline.visibleMessages,
                index,
                timeline.newMessagesFromId,
              );
              const isMe = msg.fromUserId === identity?.userId;
              const timeStr = formatMessageTime(msg.createdAt, serverNow());

              return (
                <React.Fragment key={msg.id}>
                  {startsNewDay(msg.createdAt, timeline.visibleMessages[index - 1]?.createdAt) && (
                    <DayLine time={msg.createdAt} />
                  )}
                  {msg.id === timeline.newMessagesFromId && <NewMessagesLine />}
                  <div
                    data-joined={joins.toPrevious || undefined}
                    className={`group flex gap-3 text-left ${isMe ? 'flex-row-reverse' : 'flex-row'} ${
                      joins.toPrevious ? '!mt-1' : ''
                    }`}
                  >
                    <div
                      className={joins.toPrevious ? 'invisible h-0' : 'h-fit cursor-pointer'}
                      onClick={(e) =>
                        openProfile(e, {
                          userId: msg.fromUserId,
                          displayName: msg.fromName,
                          avatarColor: msg.fromColor,
                        })
                      }
                    >
                      <Avatar
                        id={msg.fromUserId}
                        name={msg.fromName}
                        color={msg.fromColor}
                        size={34}
                      />
                    </div>

                    <div className={`max-w-[75%] ${isMe ? 'items-end' : 'items-start'}`}>
                      {!joins.toPrevious && (
                        <div
                          className={`flex items-center gap-2 mb-1 ${isMe ? 'justify-end' : 'justify-start'}`}
                        >
                          <UserName userId={msg.fromUserId} className="text-xs font-semibold">
                            {isMe ? 'Sen' : msg.fromName}
                          </UserName>
                          <span className="text-[11px] text-fg-faint">{timeStr}</span>
                          <PlainMark isSealed={msg.isSealed} createdAt={msg.createdAt} />
                        </div>
                      )}

                      <div
                        onContextMenu={(e) =>
                          openMenu(
                            e,
                            msg.fromName,
                            directMessageTextItems(e.target as Element, peer.peerId, msg.content),
                          )
                        }
                        title={joins.toPrevious ? timeStr : undefined}
                        className={`w-fit select-text break-words rounded-2xl transition-colors text-sm text-fg ${
                          isMe ? 'ml-auto' : ''
                        } ${bubbleStyle(msg.content, isMe)}`}
                      >
                        <MessageText text={msg.content} />
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
          <PendingMessages conversationId={peer.peerId} />
        </div>
      </div>

      <JumpToLatest newerCount={timeline.newerCount} onJump={timeline.showLatest} />

      {/* Input */}
      <div className="relative p-4 pt-1">
        <EmojiSuggestionList suggestions={emojiSuggestions} />
        <LengthCounter text={content} />
        <form
          onSubmit={handleSend}
          className="relative flex items-center rounded-full bg-ink pl-1.5"
        >
          <MessageTools inputRef={inputRef} onChange={setContent} />
          <input
            ref={inputRef}
            data-message-box
            type="text"
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              emojiSuggestions.update(e.target);
            }}
            onKeyDown={handleKeyDown}
            placeholder={`@${peer.peerName} kullanıcısına mesaj gönder...`}
            className="h-12 w-full rounded-full bg-transparent pl-2 pr-14 text-sm text-white placeholder-fg-mute"
          />
          <button
            type="submit"
            disabled={!content.trim() || isTooLong(content)}
            aria-label="Gönder"
            className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hi disabled:bg-transparent disabled:text-fg-faint"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
