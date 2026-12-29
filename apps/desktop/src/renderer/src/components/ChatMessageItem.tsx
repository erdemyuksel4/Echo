import React, { useState, useMemo } from 'react';
import { CornerUpLeft, Pencil, Trash2, Smile, MessageSquare } from 'lucide-react';
import { extractMediaUrls, isMentioned, isSealed, isSpoilerFile, type Message } from '@echo/shared';
import { PlainMark } from './PlainMark';
import { useCan } from '../services/permissions';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { wsService } from '../services/websocket';
import { useMessageText } from '../services/messageText';
import { serverNow } from '../services/serverClock';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';
import { FileCard } from './files/FileCard';
import { AttachmentPicture } from './AttachmentPicture';
import { PictureButton } from './ui/PictureButton';
import { QuotedMessage } from './QuotedMessage';
import { PollCard } from './PollCard';
import { SpoilerCover } from './SpoilerCover';
import { colorFor } from './ui/colors';
import { isTooLong, LengthCounter } from './ConversationParts';
import { MessageText } from './MessageText';
import { ReactionButton } from './ReactionButton';
import { RichText } from './RichText';
import { ImageViewerModal } from './ImageViewerModal';
import { messageItems, QUICK_EMOJIS } from '../services/menus/conversationMenus';
import { openProfile, openUserMenu } from '../services/menus/userMenu';
import { openDialog } from '../stores/useDialogStore';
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

interface Props {
  message: Message;
  channelId: string;
  onOpenThread?: (message: Message) => void;
  isInThreadPanel?: boolean;
  joins?: MessageJoins;
  onOpenQuote?: (messageId: string) => void;
  isHighlighted?: boolean;
  /** The current minute. Renews what is written relative to now. */
  minute: number;
}

/** Writing or somebody speaking must not draw all messages anew, only those that changed. */
const isSameMessage = (a: Props, b: Props): boolean =>
  a.message === b.message &&
  a.channelId === b.channelId &&
  a.onOpenThread === b.onOpenThread &&
  a.isInThreadPanel === b.isInThreadPanel &&
  a.joins?.toPrevious === b.joins?.toPrevious &&
  a.joins?.toNext === b.joins?.toNext &&
  a.onOpenQuote === b.onOpenQuote &&
  a.isHighlighted === b.isHighlighted &&
  a.minute === b.minute;

const ChatMessage: React.FC<Props> = ({
  message,
  channelId,
  onOpenThread,
  isInThreadPanel = false,
  joins,
  onOpenQuote,
  isHighlighted = false,
}) => {
  const identity = useAuthStore((s) => s.identity);
  const setReplyingTo = useChatStore((s) => s.setReplyingTo);
  const activeGroupId = useChatStore((s) => s.activeGroupId);
  const canModerate = useCan(activeGroupId, 'manageMessages');

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [viewerImage, setViewerImage] = useState<{ url: string; name: string } | null>(null);
  const text = useMessageText(message.channelId, message.content);

  const isAuthor = identity?.userId === message.authorId;
  const canEdit = isAuthor && !message.poll && !isSealed(message.content);
  const canDelete = isAuthor || canModerate;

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
      void wsService.editMessage(message, editContent);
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

  const askToDelete = (): void => {
    // A covered text stays covered.
    const excerpt = text.includes('||') ? '' : text.trim().replace(/\s+/g, ' ');
    const quoted = excerpt.length > 120 ? `${excerpt.slice(0, 120)}…` : excerpt;
    openDialog({
      type: 'confirm',
      title: 'Mesaj silinsin mi?',
      text: `${quoted ? `“${quoted}” ` : 'Bu mesaj '}herkesten silinir ve geri getirilemez.`,
      action: 'Mesajı sil',
      onConfirm: async () => {
        if (useChatStore.getState().connectionStatus !== 'connected') return false;
        wsService.deleteMessage(channelId, message.id);
        return true;
      },
    });
  };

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
            onEdit: canEdit ? startEditing : undefined,
            onDelete: canDelete ? askToDelete : undefined,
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
            ? 'bg-accent/25 ring-1 ring-inset ring-accent-hi hover:bg-accent/40'
            : 'bg-card hover:bg-raised-hi'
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
          onClick={() =>
            // A second press takes it back.
            setReplyingTo(useChatStore.getState().replyingTo?.id === message.id ? null : message)
          }
          className="rounded-full p-1.5 hover:bg-raised hover:text-white transition"
          title="Yanıtla"
        >
          <CornerUpLeft className="h-4 w-4" />
        </button>

        {/* Edit Button (Author only) */}
        {canEdit && (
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
            onClick={askToDelete}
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
            {!message.externalSource && (
              <PlainMark isSealed={message.isSealed} createdAt={message.createdAt} />
            )}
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
            canEnd={isAuthor || canModerate}
          />
        ) : (
          <>
            {!isOnlyMediaLink && text && (
              <div className="mt-0.5 select-text break-words text-sm text-fg">
                <MessageText text={text} />
              </div>
            )}
            {joins?.toPrevious && message.editedAt && editedTag}

            {/* Media Link Embeds (GIPHY / Tenor / Images) */}
            {mediaEmbeds.length > 0 && (
              <div className="mt-2 flex flex-col gap-2">
                {mediaEmbeds.map((embed, idx) => (
                  <SpoilerCover key={idx} isHidden={embed.isSpoiler ?? false}>
                    <PictureButton
                      url={embed.embedUrl}
                      name="GIF"
                      isGif={embed.isGif}
                      onOpen={setViewerImage}
                    />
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
                return (
                  <SpoilerCover key={att.id} isHidden={isSpoilerFile(att.name)}>
                    <AttachmentPicture attachment={att} onOpen={setViewerImage} />
                  </SpoilerCover>
                );
              }
              if (att.type === 'file' && att.p2pOffer) {
                return (
                  <FileCard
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
            {reactionsList.map(([emoji, userIds]) => (
              <ReactionButton
                key={emoji}
                emoji={emoji}
                userIds={userIds}
                onToggle={() => handleToggleReaction(emoji)}
              />
            ))}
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

export const ChatMessageItem = React.memo(ChatMessage, isSameMessage);
