import React, { useState, useEffect, useMemo } from 'react';
import {
  CornerUpLeft,
  Pencil,
  Trash2,
  Smile,
  FileText,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import {
  extractMediaUrls,
  isMentioned,
  isSpoilerFile,
  withoutSpoiler,
  type Attachment,
  type Message,
} from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { wsService } from '../services/websocket';
import { useMessageText } from '../services/messageText';
import { serverNow } from '../services/serverClock';
import { p2pFileTransferService, type P2PTransferProgress } from '../services/p2pFileTransfer';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';
import { QuotedMessage } from './QuotedMessage';
import { PollCard } from './PollCard';
import { SpoilerCover } from './SpoilerCover';
import { colorFor } from './ui/colors';
import { isTooLong, LengthCounter } from './ConversationParts';
import { RichText } from './RichText';
import { ImageViewerModal } from './ImageViewerModal';
import { SERVER_HTTP_URL } from '../config';
import { messageItems, QUICK_EMOJIS } from '../services/menus/conversationMenus';
import { openProfile, openUserMenu } from '../services/menus/userMenu';
import { openMenu } from '../stores/useMenuStore';
import type { MessageJoins } from '../services/messageGroups';
import { formatClock, formatFullDate, formatMessageTime } from '../services/messageDates';

function formatRelativeTime(timestamp: number): string {
  const diffMs = serverNow() - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} gün önce`;
}

function formatBytes(bytes: number, decimals = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

interface P2PFileCardProps {
  attachment: Attachment;
  channelId: string;
  authorId: string;
  isAuthor: boolean;
}

const P2PFileCard: React.FC<P2PFileCardProps> = ({ attachment, channelId, authorId, isAuthor }) => {
  const [progress, setProgress] = useState<P2PTransferProgress | undefined>(() =>
    p2pFileTransferService.getProgress(attachment.id),
  );

  useEffect(() => {
    const unsub = p2pFileTransferService.subscribe((p) => {
      if (p.offerId === attachment.id) {
        setProgress({ ...p });
      }
    });
    return unsub;
  }, [attachment.id]);

  const handleDownload = () => {
    const groupId = wsService.groupOf(channelId);
    if (!attachment.p2pOffer || !groupId) return;
    void p2pFileTransferService.startDownload({
      groupId,
      peerId: authorId,
      offerId: attachment.id,
      fileHash: attachment.p2pOffer.fileHash,
      name: attachment.name,
      size: attachment.size,
      mimeType: attachment.mimeType,
    });
  };

  const status = progress?.status || 'idle';
  const percent = progress?.progress || 0;

  return (
    <div className="flex flex-col gap-2 max-w-sm rounded-xl border border-line bg-ink p-3 shadow-md hover:border-accent/50 transition">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent-soft border border-accent/30">
          <FileText className="h-5 w-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-white truncate" title={attachment.name}>
            {attachment.name}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-fg-mute">
            <span>{formatBytes(attachment.size)}</span>
            <span>•</span>
            <span className="font-mono text-fg-faint">
              SHA: {attachment.p2pOffer?.fileHash.slice(0, 8)}...
            </span>
          </div>
        </div>

        {/* Download / Status Button */}
        {isAuthor && !p2pFileTransferService.isShared(attachment.p2pOffer?.fileHash ?? '') ? (
          <span
            className="px-2 py-1 text-[11px] text-fg-mute"
            title="Dosya yalnızca gönderdiğin cihazda ve Echo kapanana kadar indirilebilir"
          >
            Artık paylaşılmıyor
          </span>
        ) : isAuthor ? (
          <div className="flex items-center gap-1.5 rounded-md bg-card px-2 py-1 text-[11px] text-emerald-400 border border-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>Paylaşılıyor</span>
          </div>
        ) : status === 'completed' ? (
          <div className="flex items-center gap-1 text-emerald-400 text-xs font-medium px-2 py-1">
            <CheckCircle2 className="h-4 w-4" />
            <span>İndirildi</span>
          </div>
        ) : status === 'transferring' ? (
          <div className="flex items-center gap-1 text-accent-soft text-xs font-mono font-semibold">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>%{percent}</span>
          </div>
        ) : status === 'connecting' ? (
          <div className="flex items-center gap-1 text-amber-400 text-xs font-medium">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Bağlanıyor...</span>
          </div>
        ) : (
          <button
            onClick={handleDownload}
            className="flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-hi transition shadow"
            title="P2P İndir"
          >
            <Download className="h-3.5 w-3.5" />
            <span>İndir</span>
          </button>
        )}
      </div>

      {/* Progress bar during transfer */}
      {status === 'transferring' && (
        <div className="w-full bg-raised rounded-full h-1.5 overflow-hidden">
          <div
            className="bg-accent-hi h-1.5 rounded-full transition-all "
            style={{ width: `${percent}%` }}
          />
        </div>
      )}

      {/* Error message */}
      {status === 'error' && progress?.error && (
        <div className="flex items-center gap-1 text-[12px] text-rose-400 bg-rose-950/40 p-1.5 rounded border border-rose-800/40">
          <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
          <span>{progress.error}</span>
        </div>
      )}
    </div>
  );
};

interface Props {
  message: Message;
  channelId: string;
  currentUserRole?: 'owner' | 'admin' | 'member';
  onOpenThread?: (message: Message) => void;
  isInThreadPanel?: boolean;
  joins?: MessageJoins;
  onOpenQuote?: (messageId: string) => void;
  isHighlighted?: boolean;
}

export const ChatMessageItem: React.FC<Props> = ({
  message,
  channelId,
  currentUserRole = 'member',
  onOpenThread,
  isInThreadPanel = false,
  joins,
  onOpenQuote,
  isHighlighted = false,
}) => {
  const { identity } = useAuthStore();
  const { setReplyingTo } = useChatStore();

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [viewerImage, setViewerImage] = useState<{ url: string; name: string } | null>(null);
  const text = useMessageText(message.channelId, message.content);

  const isAuthor = identity?.userId === message.authorId;
  const canDelete = isAuthor || currentUserRole === 'owner' || currentUserRole === 'admin';

  const mediaEmbeds = useMemo(() => extractMediaUrls(text), [text]);

  const isOnlyMediaLink = useMemo(() => {
    return (
      mediaEmbeds.length === 1 &&
      Boolean(mediaEmbeds[0]) &&
      text.replaceAll('||', '').trim() === mediaEmbeds[0]?.originalUrl
    );
  }, [mediaEmbeds, text]);

  const avatarColor =
    (message.authorId === identity?.userId && identity.avatarColor) || colorFor(message.authorId);

  const author = { userId: message.authorId, displayName: message.authorName, avatarColor };
  const handleOpenUserMenu = (e: React.MouseEvent): void => openUserMenu(e, author);

  const startEditing = (): void => {
    setEditContent(text);
    setIsEditing(true);
  };

  const sentAt = formatMessageTime(message.createdAt, serverNow());
  const sentAtFull = formatFullDate(message.createdAt);

  const handleSaveEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editContent.trim() || isTooLong(editContent)) return;

    if (editContent.trim() !== text) {
      wsService.editMessage(channelId, message.id, editContent.trim());
    }
    setIsEditing(false);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSaveEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancelEdit();
    }
  };

  const handleToggleReaction = (emoji: string) => {
    if (!identity?.userId) return;
    const currentList = message.reactions?.[emoji] ?? [];
    const hasReacted = currentList.includes(identity.userId);

    if (hasReacted) {
      wsService.removeReaction(channelId, message.id, emoji);
    } else {
      wsService.addReaction(channelId, message.id, emoji);
    }
    setShowEmojiPicker(false);
  };

  // If message was deleted
  if (message.deleted) {
    return (
      <div
        data-message-id={message.id}
        className="flex items-start gap-3 -mx-4 px-4 py-1 rounded opacity-50 select-none"
      >
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold text-fg-faint bg-raised">
          ?
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-semibold text-fg-faint">{message.authorName}</span>
            <span className="text-[11px] text-fg-faint">{sentAt}</span>
          </div>
          <p className="mt-0.5 text-xs text-fg-faint italic">[Bu mesaj silindi]</p>
        </div>
      </div>
    );
  }

  const reactionsList = Object.entries(message.reactions ?? {}).filter(
    ([, userIds]) => userIds.length > 0,
  );

  if (message.authorId === 'system') {
    return (
      <div className="flex items-center gap-3 my-1.5 rounded-2xl bg-accent/25 px-4 py-2.5 text-xs text-fg-soft">
        <span className="text-base">🎉</span>
        <div className="flex-1 font-medium leading-relaxed text-fg">
          <RichText text={message.content.replace(/^🎉\s*/u, '')} />
        </div>
        <span className="text-[11px] text-fg-soft">{sentAt}</span>
      </div>
    );
  }

  const isAddressed = isMentioned(text, identity?.displayName);
  const editedTag = (
    <span className="text-[11px] text-fg-faint italic select-none" title="Düzenlendi">
      (düzenlendi)
    </span>
  );

  return (
    <div
      onContextMenu={(e) => {
        // The edit box gets the menu for text fields.
        if ((e.target as Element).matches('textarea')) return;
        openMenu(
          e,
          message.authorName,
          messageItems({
            target: e.target as Element,
            message,
            text,
            onReact: handleToggleReaction,
            onReply: () => setReplyingTo(message),
            onOpenThread:
              !isInThreadPanel && onOpenThread ? () => onOpenThread(message) : undefined,
            onEdit: isAuthor && !message.poll ? startEditing : undefined,
            onDelete: canDelete ? () => wsService.deleteMessage(channelId, message.id) : undefined,
          }),
        );
      }}
      data-message-id={message.id}
      data-highlighted={isHighlighted || undefined}
      data-joined={joins?.toPrevious || undefined}
      className={`group relative flex items-start gap-3 rounded-2xl px-3.5 transition-colors ${
        joins?.toPrevious ? '!mt-0 rounded-t-none pt-0.5' : 'pt-3'
      } ${joins?.toNext ? 'rounded-b-none pb-0.5' : 'pb-3'} ${
        isHighlighted
          ? 'bg-accent/50 ring-2 ring-inset ring-accent-hi'
          : isAddressed
            ? 'bg-accent/25 ring-1 ring-inset ring-accent-hi'
            : 'bg-card'
      }`}
    >
      {/* Action Toolbar on Hover */}
      <div className="absolute right-4 -top-3 z-20 hidden group-hover:flex items-center rounded-full bg-ink px-1.5 py-1 gap-0.5 shadow-panel text-fg-mute">
        {/* Quick Reaction Button */}
        <div className="relative">
          <button
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className="rounded-full p-1.5 hover:bg-raised hover:text-white transition"
            title="Tepki Ekle"
          >
            <Smile className="h-4 w-4" />
          </button>

          {/* Emoji Popover */}
          {showEmojiPicker && (
            <div className="absolute right-0 top-8 z-30 flex items-center gap-1 rounded-xl border border-line bg-panel p-2 shadow-2xl ">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => handleToggleReaction(emoji)}
                  className="rounded-lg p-1.5 text-base hover:bg-raised hover:scale-125 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Thread Button */}
        {!isInThreadPanel && onOpenThread && (
          <button
            onClick={() => onOpenThread(message)}
            className="rounded-full p-1.5 hover:bg-raised hover:text-accent-soft transition"
            title="Alt Başlık Başlat"
          >
            <MessageSquare className="h-4 w-4" />
          </button>
        )}

        {/* Reply Button */}
        <button
          onClick={() => setReplyingTo(message)}
          className="rounded-full p-1.5 hover:bg-raised hover:text-white transition"
          title="Yanıtla"
        >
          <CornerUpLeft className="h-4 w-4" />
        </button>

        {/* Edit Button (Author only) */}
        {isAuthor && !message.poll && (
          <button
            onClick={startEditing}
            className="rounded-full p-1.5 hover:bg-raised hover:text-white transition"
            title="Düzenle"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}

        {/* Delete Button */}
        {canDelete && (
          <button
            onClick={() => wsService.deleteMessage(channelId, message.id)}
            className="rounded-full p-1.5 hover:bg-rose-950/60 hover:text-rose-400 transition"
            title="Sil"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Author Avatar, or the time where it would be */}
      {joins?.toPrevious ? (
        <span className="w-[38px] shrink-0 select-none pt-1 text-center text-[10px] text-fg-faint opacity-0 group-hover:opacity-100">
          {formatClock(message.createdAt)}
        </span>
      ) : (
        <div
          onClick={(e) => openProfile(e, author)}
          onContextMenu={handleOpenUserMenu}
          className="cursor-pointer transition-opacity hover:opacity-90"
        >
          <Avatar
            id={message.authorId}
            name={message.authorName}
            color={avatarColor}
            size={38}
            isBot={message.authorId.startsWith('bot-')}
          />
        </div>
      )}

      {/* Message Body */}
      <div className="flex-1 min-w-0">
        {/* Reply Reference Header */}
        <QuotedMessage message={message} channelId={channelId} onOpen={onOpenQuote} />

        {/* Header (Author, Time, Edited tag) */}
        {!joins?.toPrevious && (
          <div className="flex items-baseline gap-2">
            <UserName
              userId={message.authorId}
              onClick={(e) => openProfile(e, author)}
              onContextMenu={handleOpenUserMenu}
              className="cursor-pointer select-none text-sm font-semibold hover:underline"
            >
              {message.authorName}
            </UserName>
            {message.authorId.startsWith('bot-') && (
              <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm shadow-accent/50 select-none">
                BOT
              </span>
            )}
            <span className="text-[11px] text-fg-faint select-none" title={sentAtFull}>
              {sentAt}
            </span>
            {message.editedAt && editedTag}
          </div>
        )}

        {/* Content or Edit Form */}
        {isEditing ? (
          <div className="mt-1 space-y-1">
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
              className="w-full rounded-lg border border-accent/60 bg-ink p-2 text-xs text-white placeholder-fg-faint focus:outline-none focus:ring-1 focus:ring-accent font-sans shadow-inner"
              autoFocus
            />
            <LengthCounter text={editContent} />
            <div className="flex items-center gap-2 text-[12px] text-fg-mute">
              <span>
                Kaydetmek için <strong className="text-white">Enter</strong>, iptal için{' '}
                <strong className="text-white">Esc</strong>
              </span>
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="rounded px-2 py-0.5 text-fg-mute hover:text-white"
                >
                  İptal
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="rounded-full bg-accent px-2 py-0.5 font-medium text-white hover:bg-accent-hi"
                >
                  Kaydet
                </button>
              </div>
            </div>
          </div>
        ) : message.poll ? (
          <PollCard
            poll={message.poll}
            channelId={channelId}
            messageId={message.id}
            isAuthor={isAuthor}
          />
        ) : (
          <>
            {!isOnlyMediaLink && text && (
              <div className="mt-0.5 select-text break-words text-sm text-fg">
                <RichText text={text} />
              </div>
            )}
            {joins?.toPrevious && message.editedAt && editedTag}

            {/* Media Link Embeds (GIPHY / Tenor / Images) */}
            {mediaEmbeds.length > 0 && (
              <div className="mt-2 flex flex-col gap-2">
                {mediaEmbeds.map((embed, idx) => (
                  <SpoilerCover key={idx} isHidden={embed.isSpoiler ?? false}>
                    <button
                      type="button"
                      className="relative max-w-sm overflow-hidden rounded-xl border border-line bg-card hover:border-accent/50 transition cursor-zoom-in shadow group text-left"
                      onClick={() => setViewerImage({ url: embed.embedUrl, name: 'GIF' })}
                      title="Büyütmek için tıkla"
                      data-image-url={embed.embedUrl}
                      data-image-name="GIF"
                    >
                      {embed.isGif && (
                        <span className="absolute top-1.5 left-1.5 z-10 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          GIF
                        </span>
                      )}
                      <img
                        src={embed.embedUrl}
                        alt="GIF"
                        loading="lazy"
                        className="max-h-72 w-auto object-contain rounded-xl group-hover:opacity-95 transition"
                        style={{ maxWidth: '100%' }}
                      />
                    </button>
                  </SpoilerCover>
                ))}
              </div>
            )}
          </>
        )}

        {/* Attachments Section */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="mt-2 flex flex-col gap-2">
            {message.attachments.map((att) => {
              if (att.type === 'image' || att.type === 'gif') {
                const imageUrl = att.url.startsWith('/') ? `${SERVER_HTTP_URL}${att.url}` : att.url;
                return (
                  <SpoilerCover key={att.id} isHidden={isSpoilerFile(att.name)}>
                    <button
                      className="relative max-w-sm overflow-hidden rounded-xl border border-line bg-card hover:border-accent/50 transition cursor-zoom-in shadow group"
                      onClick={() =>
                        setViewerImage({ url: imageUrl, name: withoutSpoiler(att.name) })
                      }
                      title="Büyütmek için tıkla"
                      data-image-url={imageUrl}
                      data-image-name={withoutSpoiler(att.name)}
                    >
                      {att.type === 'gif' && (
                        <span className="absolute top-1.5 left-1.5 z-10 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          GIF
                        </span>
                      )}
                      <img
                        src={imageUrl}
                        alt={withoutSpoiler(att.name)}
                        loading="lazy"
                        className="max-h-72 w-auto object-contain rounded-xl group-hover:opacity-95 transition"
                        style={{ maxWidth: '100%' }}
                      />
                    </button>
                  </SpoilerCover>
                );
              }
              if (att.type === 'file' && att.p2pOffer) {
                return (
                  <P2PFileCard
                    key={att.id}
                    attachment={att}
                    channelId={channelId}
                    authorId={message.authorId}
                    isAuthor={isAuthor}
                  />
                );
              }
              return null;
            })}
          </div>
        )}

        {/* Reactions Section */}
        {reactionsList.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5 select-none">
            {reactionsList.map(([emoji, userIds]) => {
              const hasReacted = identity?.userId ? userIds.includes(identity.userId) : false;

              return (
                <button
                  key={emoji}
                  onClick={() => handleToggleReaction(emoji)}
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors ${
                    hasReacted ? 'bg-accent text-white' : 'bg-ink text-fg-soft hover:bg-raised-hi'
                  }`}
                  title={`${userIds.length} kişi bu tepkiyi verdi`}
                >
                  <span>{emoji}</span>
                  <span className="font-semibold text-[12px]">{userIds.length}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Thread replies banner */}
        {!isInThreadPanel && (message.threadCount ?? 0) > 0 && onOpenThread && (
          <div className="mt-2 flex items-center">
            <button
              type="button"
              onClick={() => onOpenThread(message)}
              className="inline-flex items-center gap-2 rounded-full bg-ink px-3 py-1.5 hover:bg-raised-hi text-xs text-accent-soft hover:text-white transition cursor-pointer group shadow-sm"
              title="Alt başlığı görüntüle"
            >
              <MessageSquare className="h-3.5 w-3.5 text-accent-soft group-hover:scale-110 transition-transform" />
              <span className="font-semibold">{message.threadCount} Yanıt</span>
              {message.threadLastReplyAt && (
                <span className="text-[11px] text-fg-mute font-normal">
                  • Son yanıt {formatRelativeTime(message.threadLastReplyAt)}
                </span>
              )}
              <span className="text-fg-mute group-hover:text-white group-hover:translate-x-0.5 transition-transform text-[12px]">
                →
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Image Lightbox */}
      {viewerImage && (
        <ImageViewerModal
          imageUrl={viewerImage.url}
          imageName={viewerImage.name}
          onClose={() => setViewerImage(null)}
        />
      )}
    </div>
  );
};
