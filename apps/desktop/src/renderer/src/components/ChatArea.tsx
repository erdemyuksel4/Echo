import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { CornerUpLeft, Eye, EyeOff, Hash, Image, Paperclip, Send, Users, X } from 'lucide-react';
import {
  isSpoilerFile,
  toggleSpoilerFile,
  withoutSpoiler,
  type Attachment,
  type GiphyItem,
  type Message,
} from '@echo/shared';
import { formatOfKey } from '../services/textFormat';
import { QuoteContent } from './QuotedMessage';
import { formatSelection } from './FormatMenu';
import { MessageTools } from './MessageTools';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { showToast } from '../stores/useMenuStore';
import { useGroupSettings } from '../stores/useGroupSettingsStore';
import { checkMay, useOwnPermissions } from '../services/permissions';
import { useWriteBlock } from '../hooks/useWriteBlock';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useHostWindow } from '../hooks/useHostWindow';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import { useMessageText } from '../services/messageText';
import { wsService } from '../services/websocket';
import { ChatMessageItem } from './ChatMessageItem';
import { Avatar } from './ui/Avatar';
import { PinnedPolls } from './PinnedPolls';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { TransferButton } from './files/TransferButton';
import {
  DayLine,
  isTooLong,
  JumpToLatest,
  LengthCounter,
  NewMessagesLine,
  OlderMessages,
  WriteBlock,
} from './ConversationParts';
import { startsNewDay } from '../services/messageDates';
import { serverNow } from '../services/serverClock';
import { PendingMessages } from './PendingMessages';
import { useConversationTimeline } from '../hooks/useConversationTimeline';
import { ThreadPanel } from './ThreadPanel';
import { messageJoins } from '../services/messageGroups';
import { EmojiSuggestionList } from './EmojiSuggestionList';
import { useEmojiSuggestions } from '../hooks/useEmojiSuggestions';
import { quoteOf } from '../services/quotes';
import { uploadImageAttachment } from '../services/imageCompression';
import { shareFile, unshareFile } from '../services/files/sharing';
import { SERVER_HTTP_URL } from '../config';

const NO_MESSAGES: Message[] = [];

function toggleThread(message: Message): void {
  const { activeThreadMessage, setActiveThreadMessage } = useChatStore.getState();
  setActiveThreadMessage(message.id === activeThreadMessage?.id ? null : message);
}

const ReplyQuote: React.FC<{ message: Message }> = ({ message }) => {
  const text = useMessageText(message.channelId, message.content);
  return <QuoteContent text={text} original={message} />;
};

interface ChatAreaProps {
  channelId: string | null;
}

export const ChatArea: React.FC<ChatAreaProps> = ({ channelId: activeChannelId }) => {
  const hostWindow = useHostWindow();
  const isDetached = hostWindow !== window;
  const { identity } = useAuthStore();
  const {
    channels,
    activeGroupId,
    messages,
    hasOlderMessages,
    historyVersions,
    typingUsers,
    connectionStatus,
    members,
    replyingTo,
    setReplyingTo,
    activeThreadMessage,
    setActiveThreadMessage,
  } = useChatStore();

  const own = useOwnPermissions(activeGroupId);
  const canSendFiles = own.has('sendFiles');
  const writeBlock = useWriteBlock(activeGroupId);
  const { slowModeSeconds } = useGroupSettings(activeGroupId);
  const { drafts, setDraft } = useChatWindowStore();
  const inputContent = activeChannelId ? (drafts[activeChannelId] ?? '') : '';
  const setInputContent = (text: string): void => {
    if (activeChannelId) setDraft(activeChannelId, text);
  };
  const [stagedAttachments, setStagedAttachments] = useState<Attachment[]>([]);
  const [showEmojis, setShowEmojis] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showMentionPopup, setShowMentionPopup] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionIndex, setMentionIndex] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const emojiSuggestions = useEmojiSuggestions(inputRef, setInputContent);
  const dragCounterRef = useRef(0);

  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const currentMessages = (activeChannelId && messages[activeChannelId]) || NO_MESSAGES;
  const currentTyping = activeChannelId ? (typingUsers[activeChannelId] ?? []) : [];

  const timeline = useConversationTimeline({
    conversationId: activeChannelId,
    messages: currentMessages,
    historyVersion: (activeChannelId && historyVersions[activeChannelId]) || 0,
    hasMoreOnServer: Boolean(activeChannelId && hasOlderMessages[activeChannelId]),
    isOwn: (message) => message.authorId === identity?.userId,
    fetchOlder: (beforeId) => {
      if (activeChannelId) wsService.fetchHistory(activeChannelId, beforeId);
    },
    onNotFound: () =>
      showToast('Asıl mesaj bulunamadı. Silinmiş veya çok eski olabilir.', hostWindow),
  });

  // Fetch channel history on channel change or connection
  useEffect(() => {
    if (activeChannelId && connectionStatus === 'connected') {
      wsService.fetchHistory(activeChannelId);
    }
  }, [activeChannelId, connectionStatus]);

  const handleUploadImage = useCallback(
    async (file: File) => {
      if (!activeGroupId) return;
      setIsUploading(true);
      try {
        const attachment = await uploadImageAttachment(activeGroupId, file);
        setStagedAttachments((prev) => [...prev, attachment]);
      } catch (err) {
        console.error('Image upload failed:', err);
        alert(`Görsel yüklenemedi: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`);
      } finally {
        setIsUploading(false);
      }
    },
    [activeGroupId],
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!activeGroupId) return;
      const attachment = await shareFile(file, activeGroupId).catch((err: unknown) => {
        console.error('File could not be shared:', err);
        return null;
      });
      if (attachment) setStagedAttachments((prev) => [...prev, attachment]);
      else showToast(`${file.name} paylaşılamadı. Klasörler ve boş dosyalar gönderilemez.`);
    },
    [activeGroupId],
  );

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!checkMay(activeGroupId, 'sendFiles', 'Bu grupta dosya gönderme yetkin yok.')) return;
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        if (file.type.startsWith('image/')) {
          await handleUploadImage(file);
        } else {
          await handleUploadFile(file);
        }
      }
    },
    [activeGroupId, handleUploadImage, handleUploadFile],
  );

  // Drag and drop handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current++;
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current--;
    if (dragCounterRef.current === 0) setIsDraggingOver(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingOver(false);
    if (e.dataTransfer.files.length > 0) {
      await handleFiles(e.dataTransfer.files);
    }
  };

  // Clipboard paste (screenshots)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      if (!activeChannelId) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageItems = Array.from(items).filter((item) => item.type.startsWith('image/'));
      for (const item of imageItems) {
        const file = item.getAsFile();
        if (file) {
          await handleFiles([file]);
        }
      }
    };

    const { document: hostDocument } = hostWindow;
    hostDocument.addEventListener('paste', handlePaste);
    return () => hostDocument.removeEventListener('paste', handlePaste);
  }, [activeChannelId, handleFiles, hostWindow]);

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeChannelId || writeBlock) return;
    if (!inputContent.trim() && stagedAttachments.length === 0) return;
    if (isTooLong(inputContent)) return;

    const content = inputContent;
    const replyId = replyingTo?.id;
    const quote = quoteOf(replyingTo);
    const attachments = [...stagedAttachments];

    setInputContent('');
    setStagedAttachments([]);
    setReplyingTo(null);

    wsService.sendMessage(activeChannelId, content, replyId, attachments, undefined, quote);

    if (identity?.displayName) {
      useChatStore.setState((state) => {
        const current = state.typingUsers[activeChannelId] ?? [];
        return {
          typingUsers: {
            ...state.typingUsers,
            [activeChannelId]: current.filter((n) => n !== identity.displayName),
          },
        };
      });
    }
  };

  const mentionItems = useMemo(() => {
    if (!showMentionPopup) return [];
    const query = mentionQuery.toLowerCase();
    const items: Array<{
      id: string;
      displayName: string;
      subtitle?: string;
      isEveryone?: boolean;
    }> = [];

    if (!query || 'herkes'.includes(query) || 'everyone'.includes(query)) {
      items.push({
        id: 'everyone',
        displayName: 'herkes',
        subtitle: 'Bu kanaldaki herkese bildirim gönderir',
        isEveryone: true,
      });
    }

    const matchedMembers = members.filter((m) => m.displayName.toLowerCase().includes(query));
    for (const m of matchedMembers) {
      items.push({
        id: m.userId,
        displayName: m.displayName,
        subtitle: m.role === 'owner' ? 'Grup Kurucusu' : m.role === 'admin' ? 'Yönetici' : 'Üye',
      });
    }

    return items;
  }, [showMentionPopup, mentionQuery, members]);

  const insertMention = (item: { displayName: string; isEveryone?: boolean }) => {
    if (!inputRef.current) return;
    const input = inputRef.current;
    const cursorPos = input.selectionStart ?? inputContent.length;
    const textBefore = inputContent.slice(0, cursorPos);
    const textAfter = inputContent.slice(cursorPos);

    const atMatch = textBefore.match(/(@([\p{L}\p{N}_-]*))$/u);
    if (atMatch) {
      const matchIndex = atMatch.index ?? 0;
      const mentionText = item.isEveryone ? '@herkes ' : `@${item.displayName} `;
      const newContent = textBefore.slice(0, matchIndex) + mentionText + textAfter;
      setInputContent(newContent);
      setShowMentionPopup(false);
      const newCursorPos = matchIndex + mentionText.length;
      setTimeout(() => {
        input.focus();
        input.setSelectionRange(newCursorPos, newCursorPos);
      }, 0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const format = formatOfKey(e);
    if (format) {
      e.preventDefault();
      formatSelection(e.currentTarget, format, setInputContent);
      return;
    }
    if (emojiSuggestions.handleKey(e)) return;
    if (showMentionPopup && mentionItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((prev) => (prev + 1) % mentionItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((prev) => (prev - 1 + mentionItems.length) % mentionItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const selected = mentionItems[mentionIndex];
        if (selected) {
          insertMention(selected);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowMentionPopup(false);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputContent(val);
    emojiSuggestions.update(e.target);
    if (activeChannelId) {
      wsService.sendTyping(activeChannelId);
    }

    const cursorPos = e.target.selectionStart ?? val.length;
    const textBefore = val.slice(0, cursorPos);
    const atMatch = textBefore.match(/(@([\p{L}\p{N}_-]*))$/u);
    if (atMatch) {
      setShowMentionPopup(true);
      setMentionQuery(atMatch[2] ?? '');
      setMentionIndex(0);
    } else {
      setShowMentionPopup(false);
    }
  };

  const handleGifSelect = (gif: GiphyItem) => {
    if (!activeChannelId) return;
    const gifUrl = gif.url;

    // Discord-like UX:
    // If input text has content, append the GIF link
    // If input text is empty, send the GIF link immediately!
    if (inputContent.trim()) {
      setInputContent(`${inputContent.trim()} ${gifUrl}`);
      inputRef.current?.focus();
    } else {
      const replyId = replyingTo?.id;
      setReplyingTo(null);
      wsService.sendMessage(activeChannelId, gifUrl, replyId, [], undefined, quoteOf(replyingTo));
    }
  };

  const toggleSpoiler = (id: string) => {
    setStagedAttachments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, name: toggleSpoilerFile(a.name) } : a)),
    );
  };

  const removeStagedAttachment = (id: string) => {
    void unshareFile(id);
    setStagedAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  useEscapeClose(Boolean(replyingTo), () => setReplyingTo(null));

  // Answering starts with writing. The menu it was chosen in gives the focus back first.
  const replyingToId = replyingTo?.id;
  useEffect(() => {
    if (!replyingToId) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [replyingToId]);

  const minute = Math.floor(serverNow() / 60_000);

  // Popovers open inside the panel, which would otherwise be too short to show them.
  const needsPopoverRoom = showMentionPopup || showEmojis || emojiSuggestions.matches.length > 0;

  if (!activeChannel) {
    return (
      <div className="panel flex flex-1 items-center justify-center p-10 text-fg-mute">
        <div className="text-center">
          <Hash className="mx-auto h-12 w-12 opacity-40 mb-2" />
          <p className="text-sm">Bir kanal seçin</p>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-column flex h-full min-w-0 flex-1 items-start gap-3">
      <div
        className={`panel relative min-w-0 flex-[1_1_560px] flex-col ${
          isDetached
            ? 'h-full'
            : `max-h-full ${needsPopoverRoom ? 'min-h-[500px]' : 'min-h-[300px]'}`
        } ${isDetached && activeThreadMessage ? 'hidden' : 'flex'}`}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        {/* Drag Overlay */}
        {isDraggingOver && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-ink/90 m-3 rounded-2xl border-2 border-dashed border-accent-soft pointer-events-none">
            <Image className="h-14 w-14 text-accent-soft mb-3 opacity-90" />
            <p className="text-lg font-semibold text-white">Dosyayı buraya bırak</p>
            <p className="text-sm text-accent-soft mt-1">Görsel veya dosya yüklemek için</p>
          </div>
        )}

        {/* Top Indeterminate Progress Line when connecting */}
        {connectionStatus === 'connecting' && (
          <div className="h-0.5 w-full bg-card overflow-hidden absolute top-0 left-0 right-0 z-10">
            <div className="h-full w-1/3 bg-gradient-to-r from-accent via-purple-500 to-accent rounded-full animate-indeterminate" />
          </div>
        )}

        {/* Top Header */}
        <div className="panel-header">
          <div className="flex min-w-0 items-center gap-1.5">
            <Hash className="h-5 w-5 shrink-0 text-fg-mute" />
            <h1 className="panel-title">{activeChannel.name}</h1>
          </div>

          {/* Connection Status */}
          <div className="flex items-center gap-2">
            {connectionStatus === 'connecting' && (
              <div className="flex items-center gap-2 rounded-full bg-amber-950/60 border border-amber-500/30 px-2.5 py-1 text-xs text-amber-400 shadow-sm">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                <span className="font-semibold text-[12px] tracking-wide">Bağlanıyor...</span>
              </div>
            )}
            {connectionStatus === 'disconnected' && (
              <div className="flex items-center gap-2 rounded-full bg-rose-950/60 border border-rose-500/30 px-2.5 py-1 text-xs text-rose-400 shadow-sm">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                <span className="font-semibold text-[12px] tracking-wide">Çevrimdışı</span>
              </div>
            )}
            <TransferButton />
          </div>
        </div>
        <PanelDockStrip id="chat" />
        <PinnedPolls channelId={activeChannel.id} onShow={timeline.showMessage} />

        {/* Message History */}
        <div
          ref={timeline.listRef}
          onScroll={timeline.handleScroll}
          className="min-h-0 flex-auto overflow-y-auto bg-panel p-4 [overflow-anchor:none]"
        >
          <div ref={timeline.contentRef} className="space-y-2">
            {timeline.hasOlder && (
              <OlderMessages
                isLoading={timeline.isLoadingOlder}
                isListEmpty={timeline.visibleMessages.length === 0}
                onLoad={timeline.loadOlder}
              />
            )}
            {currentMessages.length === 0 ? (
              <div className="flex flex-col p-4 select-none">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-card text-white">
                  <Hash className="h-9 w-9 text-accent-soft" />
                </div>
                <h2 className="mb-2 text-2xl font-semibold text-white">
                  #{activeChannel.name} kanalına hoş geldin!
                </h2>
                <p className="text-xs text-fg-mute max-w-lg leading-relaxed">
                  Burası <span className="font-semibold text-fg">#{activeChannel.name}</span>{' '}
                  kanalının başlangıcı. Arkadaşlarınla sohbet etmeye başlamak için ilk mesajı gönder
                  veya görsel paylaş!
                </p>
              </div>
            ) : (
              timeline.visibleMessages.map((msg, index) => {
                return (
                  <React.Fragment key={msg.id}>
                    {startsNewDay(
                      msg.createdAt,
                      timeline.visibleMessages[index - 1]?.createdAt,
                    ) && <DayLine time={msg.createdAt} />}
                    {msg.id === timeline.newMessagesFromId && <NewMessagesLine />}
                    <ChatMessageItem
                      message={msg}
                      channelId={activeChannel.id}
                      onOpenQuote={timeline.showMessage}
                      isHighlighted={msg.id === timeline.highlightedId}
                      onOpenThread={toggleThread}
                      minute={minute}
                      joins={messageJoins(
                        timeline.visibleMessages,
                        index,
                        timeline.newMessagesFromId,
                      )}
                    />
                  </React.Fragment>
                );
              })
            )}
            <PendingMessages conversationId={activeChannel.id} />
          </div>
        </div>

        <JumpToLatest newerCount={timeline.newerCount} onJump={timeline.showLatest} />

        {/* Typing Indicator */}
        <div className="h-5 px-4 text-[12px] text-fg-mute italic flex items-center">
          {currentTyping.length > 0 && (
            <div className="flex items-center gap-1.5 text-accent-soft not-italic">
              <span className="flex gap-0.5 items-center">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-hi animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-accent-hi animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-accent-hi animate-bounce" />
              </span>
              <span className="text-[12px] font-medium text-fg-soft">
                {currentTyping.join(', ')}{' '}
                {currentTyping.length === 1 ? 'yazıyor...' : 'yazıyorlar...'}
              </span>
            </div>
          )}
        </div>

        {/* Input Form */}
        <div className="p-4 pt-1 relative">
          {/* Mention Autocomplete Popover */}
          {showMentionPopup && mentionItems.length > 0 && (
            <div className="absolute bottom-full left-4 right-4 mb-2 z-50 rounded-2xl bg-ink shadow-panel p-2 max-h-56 overflow-y-auto">
              <div className="flex items-center justify-between px-3 py-1 text-[12px] font-semibold text-fg-mute mb-1">
                <span>Etiketlenecek Kişi veya Grup</span>
                <span className="text-[10px] font-mono text-fg-faint">Tab / Enter ile seç</span>
              </div>
              <div className="space-y-0.5">
                {mentionItems.map((item, idx) => {
                  const isSelected = idx === mentionIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => insertMention(item)}
                      onMouseEnter={() => setMentionIndex(idx)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        isSelected
                          ? 'bg-accent/30 text-white font-medium border border-accent/40'
                          : 'text-fg-soft hover:bg-raised border border-transparent'
                      }`}
                    >
                      {item.isEveryone ? (
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                          <Users className="h-4 w-4" />
                        </div>
                      ) : (
                        <Avatar id={item.id} name={item.displayName} size={28} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold truncate">
                            {item.isEveryone ? '@herkes' : `@${item.displayName}`}
                          </span>
                          {item.isEveryone && (
                            <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[10px] font-semibold text-amber-300 border border-amber-500/30">
                              Herkes
                            </span>
                          )}
                        </div>
                        {item.subtitle && (
                          <p className="text-[11px] text-fg-mute truncate">{item.subtitle}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <EmojiSuggestionList suggestions={emojiSuggestions} />

          {/* Reply Preview Bar */}
          {replyingTo && (
            <div
              data-reply-bar
              className="flex items-center justify-between mb-2 rounded-2xl bg-ink px-4 py-2.5 text-xs text-fg-soft"
            >
              <div className="flex min-w-0 items-center gap-2">
                <CornerUpLeft className="h-3.5 w-3.5 text-accent-soft flex-shrink-0" />
                <span className="shrink-0">
                  <strong className="text-white">@{replyingTo.authorName}</strong> kullanıcısına
                  yanıt veriliyor:
                </span>
                <ReplyQuote message={replyingTo} />
              </div>
              <span className="ml-3 shrink-0 text-[11px] text-fg-faint">Esc ile vazgeç</span>
            </div>
          )}

          {/* Staged Attachment Tray */}
          {stagedAttachments.length > 0 && (
            <div
              className={`flex flex-wrap gap-2 mb-2 rounded-2xl bg-ink px-3 py-3 ${replyingTo ? '' : ''}`}
            >
              {stagedAttachments.map((att) => (
                <div
                  key={att.id}
                  className="relative group flex items-center gap-2 rounded-lg bg-panel border border-line px-2 py-1.5"
                >
                  {att.type === 'image' || att.type === 'gif' ? (
                    <img
                      src={att.url.startsWith('/') ? `${SERVER_HTTP_URL}${att.url}` : att.url}
                      alt={att.name}
                      className={`h-10 w-10 rounded object-cover ${isSpoilerFile(att.name) ? 'blur-sm' : ''}`}
                    />
                  ) : (
                    <div className="h-10 w-10 flex items-center justify-center rounded bg-accent/20 border border-accent/30">
                      <Paperclip className="h-5 w-5 text-accent-soft" />
                    </div>
                  )}
                  <span className="text-[11px] text-fg-soft max-w-[80px] truncate">
                    {withoutSpoiler(att.name)}
                  </span>
                  {att.type !== 'file' && (
                    <button
                      type="button"
                      aria-pressed={isSpoilerFile(att.name)}
                      title={isSpoilerFile(att.name) ? 'Spoiler işaretini kaldır' : 'Spoiler yap'}
                      onClick={() => toggleSpoiler(att.id)}
                      className={`rounded-full p-1.5 transition hover:bg-raised hover:text-white ${
                        isSpoilerFile(att.name) ? 'bg-accent text-white' : 'text-fg-mute'
                      }`}
                    >
                      {isSpoilerFile(att.name) ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  <button
                    onClick={() => removeStagedAttachment(att.id)}
                    className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-rose-600 text-white flex items-center justify-center hover:bg-rose-500 transition"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <LengthCounter text={inputContent} />

          {slowModeSeconds > 0 && !own.has('manageMessages') && !writeBlock && (
            <p className="mb-1.5 px-3 text-xs text-fg-mute">
              Yavaş mod açık: iki mesaj arasında {slowModeSeconds} saniye beklenir.
            </p>
          )}
          {writeBlock && <WriteBlock text={writeBlock} />}

          {/* Input Row */}
          <form
            onSubmit={handleSendMessage}
            hidden={writeBlock !== null}
            className="relative [&:not([hidden])]:flex items-center gap-1 rounded-full bg-ink p-1.5"
          >
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={async (e) => {
                if (e.target.files) {
                  await handleFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            {canSendFiles && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || connectionStatus !== 'connected'}
                className="icon-button !bg-transparent hover:!bg-raised disabled:opacity-40"
                title="Dosya veya görsel gönder"
              >
                {isUploading ? (
                  <svg
                    className="h-4 w-4 animate-spin text-accent-soft"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                  </svg>
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </button>
            )}

            <MessageTools
              inputRef={inputRef}
              onChange={setInputContent}
              onToggle={setShowEmojis}
              onGif={connectionStatus === 'connected' ? handleGifSelect : undefined}
              pollChannelId={
                connectionStatus === 'connected' && own.has('createPolls')
                  ? activeChannel.id
                  : undefined
              }
            />

            {/* Text Input */}
            <div className="flex-1 relative">
              <input
                ref={inputRef}
                data-message-box
                type="text"
                value={inputContent}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder={
                  stagedAttachments.length > 0
                    ? 'Mesaj ekle (isteğe bağlı)...'
                    : `#${activeChannel.name} kanalına mesaj gönder`
                }
                className="h-9 w-full bg-transparent pl-2 pr-12 text-sm text-white placeholder-fg-mute focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  (!inputContent.trim() && stagedAttachments.length === 0) ||
                  isTooLong(inputContent)
                }
                aria-label="Gönder"
                className="absolute right-0 top-0 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hi disabled:bg-transparent disabled:text-fg-faint"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>

      {activeThreadMessage && activeChannel && (
        <ThreadPanel
          channelId={activeChannel.id}
          rootMessage={activeThreadMessage}
          channelName={activeChannel.name}
          onClose={() => setActiveThreadMessage(null)}
        />
      )}
    </div>
  );
};
