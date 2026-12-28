import React from 'react';
import { CornerUpLeft } from 'lucide-react';
import type { Message } from '@echo/shared';
import { quoteText, useMessageText } from '../services/messageText';
import { useAttachmentUrl } from '../services/sealedFiles';
import { quotePreview } from '../services/quotes';
import { useChatStore } from '../stores/useChatStore';
import { UserName } from './ui/UserName';

/** The text and the small picture of a quoted message. */
export const QuoteContent: React.FC<{ text: string; original?: Message }> = ({
  text,
  original,
}) => {
  const preview = quotePreview(text, original);
  const { url } = useAttachmentUrl(preview.picture ?? undefined);
  return (
    <>
      {preview.picture && url && (
        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-ink">
          <img
            src={url}
            alt=""
            data-quote-picture
            className={`h-full w-full object-cover ${preview.picture.isSpoiler ? 'blur-md' : ''}`}
          />
        </span>
      )}
      <span className="min-w-0 truncate text-fg-soft">{preview.text}</span>
    </>
  );
};

interface Props {
  message: Message;
  channelId: string;
  /** Goes to the original message. */
  onOpen?: (messageId: string) => void;
}

/** Above a reply: who and what it answers. */
export const QuotedMessage: React.FC<Props> = ({ message, channelId, onOpen }) => {
  const { replyTo } = message;
  const original = useChatStore((s) => s.messages[channelId]?.find((m) => m.id === replyTo));
  const originalText = useMessageText(channelId, original?.content ?? '');
  if (!replyTo || !message.replyToAuthorName) return null;

  const isDeleted = original?.deleted ?? false;
  return (
    <button
      type="button"
      data-quote
      disabled={isDeleted || !onOpen}
      title={onOpen && !isDeleted ? 'Asıl mesaja git' : undefined}
      onClick={() => onOpen?.(replyTo)}
      className="mb-1.5 flex w-fit max-w-full select-none items-center gap-2 rounded-xl border-l-4 border-accent-hi bg-ink px-3 py-1.5 text-left text-xs enabled:hover:bg-raised"
    >
      <CornerUpLeft className="h-3.5 w-3.5 shrink-0 text-accent-soft" />
      <UserName
        userId={original?.authorId ?? ''}
        className="max-w-[40%] shrink-0 truncate font-semibold"
      >
        {message.replyToAuthorName}
      </UserName>
      {isDeleted ? (
        <span className="italic text-fg-mute">Asıl mesaj silindi</span>
      ) : (
        <QuoteContent
          text={original ? originalText : quoteText(message.replyToContent)}
          original={original}
        />
      )}
    </button>
  );
};
