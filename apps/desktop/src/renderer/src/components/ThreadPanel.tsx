import React, { useState, useEffect, useRef } from 'react';
import { Send, MessageSquare } from 'lucide-react';
import { THREAD_WIDTH, type GiphyItem, type Message } from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { wsService } from '../services/websocket';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useHostWindow } from '../hooks/useHostWindow';
import { ChatMessageItem } from './ChatMessageItem';
import { isTooLong, LengthCounter, WriteBlock } from './ConversationParts';
import { useWriteBlock } from '../hooks/useWriteBlock';
import { EmojiSuggestionList } from './EmojiSuggestionList';
import { useEmojiSuggestions } from '../hooks/useEmojiSuggestions';
import { MessageTools } from './MessageTools';
import { formatSelection } from './FormatMenu';
import { formatOfKey } from '../services/textFormat';
import { PendingMessages } from './PendingMessages';
import { serverNow } from '../services/serverClock';
import { messageJoins } from '../services/messageGroups';

interface ThreadPanelProps {
  channelId: string;
  rootMessage: Message;
  channelName: string;
  onClose: () => void;
}

export const ThreadPanel: React.FC<ThreadPanelProps> = ({
  channelId,
  rootMessage,
  channelName,
  onClose,
}) => {
  const { threadMessages } = useChatStore();
  const minute = Math.floor(serverNow() / 60_000);
  const [content, setContent] = useState('');
  const isDetached = useHostWindow() !== window;
  useEscapeClose(true, onClose);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const messages = threadMessages[rootMessage.id] ?? [];

  // Fetch thread history on mount or rootMessage change
  useEffect(() => {
    wsService.fetchThread(channelId, rootMessage.id);
  }, [channelId, rootMessage.id]);

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Auto focus input
  useEffect(() => {
    inputRef.current?.focus();
  }, [rootMessage.id]);

  const emojiSuggestions = useEmojiSuggestions(inputRef, setContent);
  const sendGif = (gif: GiphyItem): void =>
    wsService.sendMessage(channelId, gif.url, undefined, undefined, rootMessage.id);

  const writeBlock = useWriteBlock(useChatStore((s) => s.activeGroupId));

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || writeBlock || isTooLong(trimmed)) return;

    wsService.sendMessage(channelId, trimmed, undefined, undefined, rootMessage.id);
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
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      style={isDetached ? undefined : { flex: `0 1 ${THREAD_WIDTH}px` }}
      className={`panel relative flex min-w-0 flex-col ${isDetached ? 'h-full w-full' : 'max-h-full'}`}
    >
      <button
        type="button"
        data-dock-strip
        title="Kapatmak için çift tıkla"
        aria-label="Alt başlığı kapat"
        className="absolute inset-x-0 top-0 z-20 h-2.5 cursor-default bg-white/5 transition-colors hover:bg-white/15"
        onDoubleClick={onClose}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onClose();
        }}
      />
      {/* Panel Header */}
      <div className="panel-header">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex flex-col min-w-0">
            <span className="truncate text-base font-semibold text-white">Alt Başlık</span>
            <span className="text-[11px] text-fg-mute truncate">#{channelName} kanalında</span>
          </div>
        </div>
      </div>

      {/* Root Message Box (Sticky Preview) */}
      <div className="p-3">
        <div className="section-label mb-1 px-1">
          <span>İlk mesaj</span>
        </div>
        <div>
          <ChatMessageItem
            minute={minute}
            message={rootMessage}
            channelId={channelId}
            isInThreadPanel={true}
          />
        </div>
      </div>

      {/* Thread Messages List */}
      <div className="min-h-0 flex-auto space-y-2 overflow-y-auto bg-panel p-3">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center text-center p-6 select-none">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent-soft mb-3 border border-accent/20">
              <MessageSquare className="h-6 w-6" />
            </div>
            <h4 className="text-xs font-semibold text-fg">Henüz yanıt yok</h4>
            <p className="mt-1 text-[12px] text-fg-mute max-w-xs leading-relaxed">
              Bu alt başlıkta ilk mesajı göndererek sohbeti başlatın.
            </p>
          </div>
        ) : (
          messages.map((msg, index) => (
            <ChatMessageItem
              key={msg.id}
              message={msg}
              channelId={channelId}
              isInThreadPanel={true}
              minute={minute}
              joins={messageJoins(messages, index)}
            />
          ))
        )}
        <PendingMessages conversationId={channelId} threadId={rootMessage.id} />
        <div ref={messagesEndRef} />
      </div>

      {/* Thread Input Area */}
      <div className="relative p-3">
        <EmojiSuggestionList suggestions={emojiSuggestions} />
        <LengthCounter text={content} />
        {writeBlock && <WriteBlock text={writeBlock} />}
        <form
          onSubmit={handleSend}
          hidden={writeBlock !== null}
          className="relative [&:not([hidden])]:flex items-center gap-2"
        >
          <MessageTools inputRef={inputRef} onChange={setContent} onGif={sendGif} />
          <div className="relative flex-1 flex items-center">
            <input
              ref={inputRef}
              type="text"
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                emojiSuggestions.update(e.target);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Alt mesaja yanıt yaz..."
              className="h-10 w-full rounded-full bg-ink px-4 text-xs text-white placeholder-fg-mute"
            />
          </div>

          <button
            type="submit"
            disabled={!content.trim() || isTooLong(content)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-hi disabled:opacity-40 disabled:hover:bg-accent transition shadow-sm flex-shrink-0"
            title="Gönder (Enter)"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
