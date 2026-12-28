import { useEffect, useState } from 'react';
import { openFile, splitFileKey } from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { getSignedAuthHeaders } from './signedFetch';

/** Other types could be pages that run scripts, and the address belongs to this app. */
const SHOWN_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
/** Scrolling back and forth should not download a picture again each time. */
const KEEP_MS = 60_000;

interface OpenedFile {
  address: Promise<string>;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
}
const files = new Map<string, OpenedFile>();

const addressOf = (url: string): string => (url.startsWith('/') ? `${SERVER_HTTP_URL}${url}` : url);

async function download(url: string, key: string, mimeType: string): Promise<string> {
  const groupId = /^\/api\/groups\/([^/]+)\/attachments\/[0-9A-Za-z]+$/.exec(url)?.[1];
  if (!groupId) throw new Error('Not a file of a group');
  const response = await fetch(addressOf(url), {
    headers: await getSignedAuthHeaders(`attachment:${groupId.toLowerCase()}`),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const opened = await openFile(new Uint8Array(await response.arrayBuffer()), key);
  const type = SHOWN_TYPES.has(mimeType) ? mimeType : 'application/octet-stream';
  return URL.createObjectURL(new Blob([opened as BlobPart], { type }));
}

function hold(fullUrl: string, url: string, key: string, mimeType: string): OpenedFile {
  const known = files.get(fullUrl);
  if (known) {
    clearTimeout(known.timer);
    known.users++;
    return known;
  }
  const file: OpenedFile = { address: download(url, key, mimeType), users: 1 };
  files.set(fullUrl, file);
  // The next one who needs it tries again.
  file.address.catch(() => files.delete(fullUrl));
  return file;
}

function release(fullUrl: string, file: OpenedFile): void {
  if (--file.users > 0) return;
  file.timer = setTimeout(() => {
    if (files.get(fullUrl) === file) files.delete(fullUrl);
    void file.address.then(
      (address) => URL.revokeObjectURL(address),
      () => undefined,
    );
  }, KEEP_MS);
}

type FileState = { url: string | null; hasFailed: boolean };

/** Where the page finds an attachment; an encrypted one is downloaded and opened first. */
export function useAttachmentUrl(
  attachment: { url: string; mimeType?: string } | undefined,
): FileState {
  const fullUrl = attachment?.url ?? '';
  const mimeType = attachment?.mimeType ?? '';
  const { url, key } = splitFileKey(fullUrl);
  const [opened, setOpened] = useState<(FileState & { of: string }) | null>(null);

  useEffect(() => {
    if (!key) return;
    let isCurrent = true;
    const file = hold(fullUrl, url, key, mimeType);
    file.address.then(
      (address) => isCurrent && setOpened({ of: fullUrl, url: address, hasFailed: false }),
      (err: unknown) => {
        console.warn('An encrypted file could not be opened:', err);
        if (isCurrent) setOpened({ of: fullUrl, url: null, hasFailed: true });
      },
    );
    return () => {
      isCurrent = false;
      release(fullUrl, file);
    };
  }, [fullUrl, url, key, mimeType]);

  if (!key) return { url: addressOf(url), hasFailed: false };
  return opened?.of === fullUrl ? opened : { url: null, hasFailed: false };
}
