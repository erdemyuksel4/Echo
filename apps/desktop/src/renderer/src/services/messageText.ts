import { useEffect, useState } from 'react';
import {
  decryptText,
  deriveKeyFromSecret,
  hideSpoilers,
  isE2EEMessage,
  isSealed,
  parseE2EEMessage,
} from '@echo/shared';
import { LOCKED_TEXT } from './sealedMessages';

/**
 * Versions up to 0.1.80 scrambled channel messages with a key that everybody can compute from the
 * channel id. That protected nothing, so new messages are plain; the old ones still get read here.
 */
const UNREADABLE = 'Bu eski mesaj okunamadı.';
const keys = new Map<string, Promise<CryptoKey>>();
const readTexts = new Map<string, string>();

function keyOf(channelId: string): Promise<CryptoKey> {
  const known = keys.get(channelId) ?? deriveKeyFromSecret(`Echo-Secret-Channel-${channelId}`);
  keys.set(channelId, known);
  return known;
}

/** The text without waiting, or null when it has to be read first. */
function readyText(content: string): string | null {
  if (isSealed(content)) return LOCKED_TEXT;
  return isE2EEMessage(content) ? (readTexts.get(content) ?? null) : content;
}

export async function readMessageText(channelId: string, content: string): Promise<string> {
  const ready = readyText(content);
  if (ready !== null) return ready;
  const parsed = parseE2EEMessage(content);
  if (!parsed) return UNREADABLE;
  try {
    const text = await decryptText(parsed.cipherText, parsed.iv, await keyOf(channelId));
    readTexts.set(content, text);
    return text;
  } catch {
    return UNREADABLE;
  }
}

export function useMessageText(channelId: string, content: string): string {
  const [read, setRead] = useState<{ content: string; text: string } | null>(null);
  const ready = readyText(content);
  useEffect(() => {
    if (readyText(content) !== null) return;
    let isCurrent = true;
    void readMessageText(channelId, content).then((text) => {
      if (isCurrent) setRead({ content, text });
    });
    return () => {
      isCurrent = false;
    };
  }, [channelId, content]);
  return ready ?? (read?.content === content ? read.text : '');
}

/** The quoted start of a message; from an old scrambled one nothing can be shown. */
export const quoteText = (quote: string | null | undefined): string =>
  quote && !isE2EEMessage(quote) ? hideCutSpoiler(quote) : '';

/** A quote can end inside a spoiler. */
const hideCutSpoiler = (text: string): string => hideSpoilers(text).replace(/\|\|.*$/s, '▒▒▒▒');
