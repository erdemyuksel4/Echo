import {
  extractMediaUrls,
  hideSpoilers,
  isSealed,
  isSpoilerFile,
  splitFileKey,
  type Attachment,
  type Message,
} from '@echo/shared';

export interface QuotePreview {
  text: string;
  /** An encrypted picture keeps its key in the address; its type is needed to open it. */
  picture: { url: string; isSpoiler: boolean; mimeType?: string } | null;
}

const isPicture = (attachment: Attachment): boolean =>
  attachment.type === 'image' || attachment.type === 'gif';

/** What a quote shows of a message: its text, and its first picture if it has one. */
export function quotePreview(
  text: string,
  original?: Pick<Message, 'attachments' | 'poll'>,
): QuotePreview {
  const attachments = original?.attachments ?? [];
  const attached = attachments.find(isPicture);
  const linked = extractMediaUrls(text)[0];
  const picture = attached
    ? {
        url: attached.url,
        isSpoiler: isSpoilerFile(attached.name),
        ...(splitFileKey(attached.url).key && { mimeType: attached.mimeType }),
      }
    : linked
      ? { url: linked.embedUrl, isSpoiler: linked.isSpoiler ?? false }
      : null;

  // The address of a picture that is shown says nothing more.
  const words = linked && !attached && picture ? text.replace(linked.originalUrl, '') : text;
  const written = hideSpoilers(words.replace(/^\s*\|\|\s*\|\|\s*$/, '')).trim();
  if (original?.poll) return { text: `Anket: ${original.poll.question}`, picture: null };
  if (written) return { text: written, picture };
  if (picture) return { text: 'Görsel', picture };
  const file = attachments[0];
  // Without the original, only messages with an attachment have no text to quote.
  return { text: file ? `Dosya: ${file.name}` : 'Görsel veya dosya', picture: null };
}

/** The start of a message we answer, which goes along encrypted. */
export function quoteOf(message: Message | null | undefined): string | undefined {
  if (!message || isSealed(message.content)) return undefined;
  const start = message.content || quotePreview('', message).text;
  // Half of an emoji would not be valid text.
  return start.slice(0, 100).replace(/[\uD800-\uDBFF]$/, '') || undefined;
}
