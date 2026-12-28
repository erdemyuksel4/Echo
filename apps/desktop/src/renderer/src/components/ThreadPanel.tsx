import React, { useState, useEffect, useRef } from 'react';
import { X, Send, MessageSquare, Smile } from 'lucide-react';
import { type Message } from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { wsService } from '../services/websocket';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useHostWindow } from '../hooks/useHostWindow';
import { ChatMessageItem } from './ChatMessageItem';
import { isTooLong, LengthCounter } from './ConversationParts';
import { PendingMessages } from './PendingMessages';
import { messageJoins } from '../services/messageGroups';

interface ThreadPanelProps {
  channelId: string;
  rootMessage: Message;
  channelName: string;
  currentUserRole?: 'owner' | 'admin' | 'member';
  onClose: () => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '😂', '🎉', '🚀', '👀'];

export const ThreadPanel: React.FC<ThreadPanelProps> = ({
  channelId,
  rootMessage,
  channelName,
  currentUserRole = 'member',
  onClose,
}) => {
  const { threadMessages } = useChatStore();
  const [content, setContent] = useState('');
  const isDetached = useHostWindow() !== window;
  useEscapeClose(true, onClose);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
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

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || isTooLong(trimmed)) return;

    wsService.sendMessage(channelId, trimmed, undefined, undefined, rootMessage.id);
    setContent('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const handleAddEmoji = (emoji: string) => {
    setContent((prev) => prev + emoji);
    setShowEmojiPicker(false);
    inputRef.current?.focus();
  };

  return (
    <div
      className={`panel flex flex-shrink-0 flex-col ${
        isDetached ? 'h-full w-full' : 'max-h-full w-80 xl:w-96'
      }`}
    >
      {/* Panel Header */}
      <div className="panel-header">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex flex-col min-w-0">
            <span className="truncate text-base font-semibold text-white">Alt Başlık</span>
            <span className="text-[11px] text-fg-mute truncate">#{channelName} kanalında</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="icon-button"
          title="Alt Başlığı Kapat (Esc)"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Root Message Box (Sticky Preview) */}
      <div className="p-3">
        <div className="section-label mb-1 px-1">
          <span>İlk mesaj</span>
        </div>
        <div>
          <ChatMessageItem
            message={rootMessage}
            channelId={channelId}
            currentUserRole={currentUserRole}
            isInThreadPanel={true}
          />
        </div>
      </div>

      {/* Thread Messages List */}
      <div className="min-h-0 flex-auto space-y-2 overflow-y-auto p-3">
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
              currentUserRole={currentUserRole}
              isInThreadPanel={true}
              joins={messageJoins(messages, index)}
            />
          ))
        )}
        <PendingMessages conversationId={channelId} threadId={rootMessage.id} />
        <div ref={messagesEndRef} />
      </div>

      {/* Thread Input Area */}
      <div className="relative p-3">
        {/* Emoji Popover */}
        {showEmojiPicker && (
          <div className="absolute left-3 bottom-14 z-30 flex items-center gap-1 rounded-2xl bg-ink p-2 shadow-panel">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleAddEmoji(emoji)}
                className="rounded-lg p-1.5 text-base hover:bg-raised hover:scale-125 transition-transform"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <LengthCounter text={content} />
        <form onSubmit={handleSend} className="flex items-center gap-2">
          <div className="relative flex-1 flex items-center">
            <input
              ref={inputRef}
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Alt mesaja yanıt yaz..."
              className="h-10 w-full rounded-full bg-ink pl-4 pr-10 text-xs text-white placeholder-fg-mute"
            />
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="absolute right-2 text-fg-mute hover:text-white transition p-1 rounded-md"
              title="Emoji Ekle"
            >
              <Smile className="h-4 w-4" />
            </button>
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
