import React, { useState, useEffect } from 'react';
import { Send, ShieldCheck } from 'lucide-react';
import { parseMarkdownTokens, type DmMessage, type MarkdownToken } from '@echo/shared';
import { useDmStore, type ActivePeer } from '../stores/useDmStore';
import { directMessageTextItems } from '../services/menus/conversationMenus';
import { openProfile } from '../services/menus/userMenu';
import { openMenu } from '../stores/useMenuStore';
import { Avatar } from './ui/Avatar';
import { useAuthStore } from '../stores/useAuthStore';
import { dmWebSocketService } from '../services/dmWebsocket';
import { useHostWindow } from '../hooks/useHostWindow';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import { NewMessagesLine, OlderMessages } from './ConversationParts';
import { useConversationTimeline } from '../hooks/useConversationTimeline';
import { PanelDockStrip } from './panels/PanelDockStrip';

const NO_MESSAGES: DmMessage[] = [];

interface DmChatAreaProps {
  peer: ActivePeer;
}

export const DmChatArea: React.FC<DmChatAreaProps> = ({ peer }) => {
  const { identity } = useAuthStore();
  const { messages, hasMoreHistory, historyVersions } = useDmStore();
  const isDetached = useHostWindow() !== window;
  const content = useChatWindowStore((s) => s.drafts[peer.peerId] ?? '');
  const setDraft = useChatWindowStore((s) => s.setDraft);
  const setContent = (text: string): void => setDraft(peer.peerId, text);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<number, boolean>>({});

  const peerMessages = messages[peer.peerId] ?? NO_MESSAGES;

  // Fetch history on peer change
  useEffect(() => {
    dmWebSocketService.fetchHistory(peer.peerId);
  }, [peer.peerId]);

  // Mark read
  useEffect(() => {
    if (peerMessages.length > 0) {
      const lastMsg = peerMessages[peerMessages.length - 1]!;
      dmWebSocketService.markRead(peer.peerId, lastMsg.id);
    }
  }, [peer.peerId, peerMessages.length]);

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
    if (!content.trim()) return;

    dmWebSocketService.sendDm(peer.peerId, content.trim());
    setContent('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const renderContentTokens = (text: string) => {
    const tokens = parseMarkdownTokens(text);
    return tokens.map((token: MarkdownToken, idx: number) => {
      switch (token.type) {
        case 'text':
          return <span key={idx}>{token.content}</span>;
        case 'bold':
          return (
            <strong key={idx} className="font-semibold text-white">
              {token.content}
            </strong>
          );
        case 'italic':
          return (
            <em key={idx} className="italic text-fg">
              {token.content}
            </em>
          );
        case 'strike':
          return (
            <del key={idx} className="line-through text-fg-mute">
              {token.content}
            </del>
          );
        case 'code':
          return (
            <code
              key={idx}
              className="rounded bg-ink px-1.5 py-0.5 font-mono text-xs text-accent-soft border border-line"
            >
              {token.content}
            </code>
          );
        case 'codeblock':
          return (
            <pre
              key={idx}
              className="my-2 overflow-x-auto rounded-lg border border-line bg-ink p-3 font-mono text-xs text-fg shadow-inner"
            >
              <code>{token.content}</code>
            </pre>
          );
        case 'spoiler': {
          const isRevealed = Boolean(revealedSpoilers[idx]);
          return (
            <span
              key={idx}
              onClick={() => setRevealedSpoilers((prev) => ({ ...prev, [idx]: !prev[idx] }))}
              className={`cursor-pointer rounded px-1.5 py-0.5 transition ${
                isRevealed
                  ? 'bg-raised text-fg'
                  : 'bg-raised-hi text-transparent hover:bg-raised-hi select-none'
              }`}
            >
              {token.content}
            </span>
          );
        }
        case 'mention':
          return (
            <span
              key={idx}
              className="rounded px-1.5 py-0.5 font-semibold text-xs bg-raised text-accent-soft"
            >
              @{token.target}
            </span>
          );
        case 'link':
          return (
            <a
              key={idx}
              href={token.url}
              target="_blank"
              rel="noreferrer"
              className="text-accent-soft underline hover:text-accent-soft transition break-all"
            >
              {token.text}
            </a>
          );
        default:
          return null;
      }
    });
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
            <div className="font-semibold text-white text-base leading-5">{peer.peerName}</div>
            <div className="text-[11px] text-fg-mute flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Direkt Mesajlaşma</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-fg-mute">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          {!isDetached && <span className="text-[12px]">Uçtan Uca Doğrulanmış</span>}
        </div>
      </div>
      <PanelDockStrip id="chat" />

      {/* Messages */}
      <div
        ref={timeline.listRef}
        onScroll={timeline.handleScroll}
        className="min-h-0 flex-auto overflow-y-auto p-4 [overflow-anchor:none]"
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
                Bu kullanıcıyla paylaşılan ortak grubunuz bulunuyor. İlk mesajı siz gönderin!
              </p>
            </div>
          ) : (
            timeline.visibleMessages.map((msg) => {
              const isMe = msg.fromUserId === identity?.userId;
              const timeStr = new Date(msg.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <React.Fragment key={msg.id}>
                  {msg.id === timeline.newMessagesFromId && <NewMessagesLine />}
                  <div className={`flex gap-3 text-left ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                    <div
                      className="h-fit cursor-pointer"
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
                      <div
                        className={`flex items-center gap-2 mb-1 ${isMe ? 'justify-end' : 'justify-start'}`}
                      >
                        <span className="font-semibold text-xs text-white">
                          {isMe ? 'Sen' : msg.fromName}
                        </span>
                        <span className="text-[11px] text-fg-faint">{timeStr}</span>
                      </div>

                      <div
                        onContextMenu={(e) =>
                          openMenu(
                            e,
                            msg.fromName,
                            directMessageTextItems(e.target as Element, peer.peerId, msg.content),
                          )
                        }
                        className={`select-text break-words rounded-2xl px-4 py-2.5 text-sm text-fg ${
                          isMe ? 'bg-accent text-white rounded-tr-none' : 'bg-card rounded-tl-none'
                        }`}
                      >
                        {renderContentTokens(msg.content)}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>

      {/* Input */}
      <div className="p-4 pt-1">
        <form onSubmit={handleSend} className="relative flex items-center">
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`@${peer.peerName} kullanıcısına mesaj gönder...`}
            className="h-12 w-full rounded-full bg-ink pl-5 pr-14 text-sm text-white placeholder-fg-mute"
          />
          <button
            type="submit"
            disabled={!content.trim()}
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
