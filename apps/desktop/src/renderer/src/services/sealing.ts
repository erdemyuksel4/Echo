import {
  isSealed,
  sealFile,
  withFileKey,
  type Attachment,
  type PollDraft,
  type SealRequest,
  type SealedBodyInput,
} from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { findPublicKey } from './publicKeys';
import { getSignedAuthHeaders } from './signedFetch';

const CHUNK_BYTES = 180 * 1024;
const KEY_CHECK_MS = 500;
/** Somebody who is online normally passes the key on within a few seconds. */
const NEW_KEY_AFTER_CHECKS = 12;
const MAX_KEY_CHECKS = 40;

export const NO_GROUP_KEY = 'Grubun şifreleme anahtarı henüz gelmedi, birazdan tekrar dene.';
const NO_PERSON_KEY =
  'Bu kişinin şifreleme anahtarı bilinmiyor. Echo’yu güncelleyip bir kez açması gerekiyor.';

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

interface SealedFile {
  /** What the server may know: that there is a file, and how large it is. */
  shell: Attachment | null;
  inner: Attachment;
}

async function upload(groupId: string, attachment: Attachment): Promise<SealedFile> {
  // Everything else is only an address, or a file that goes from person to person.
  if (!attachment.url.startsWith('data:')) return { shell: null, inner: attachment };
  const data = await (await fetch(attachment.url)).arrayBuffer();
  const { sealed, key } = await sealFile(new Uint8Array(data));
  const chunks = [];
  for (let start = 0; start < sealed.length; start += CHUNK_BYTES) {
    const dataBase64 = toBase64(sealed.subarray(start, start + CHUNK_BYTES));
    chunks.push({ index: chunks.length, dataBase64 });
  }
  const response = await fetch(`${SERVER_HTTP_URL}/api/groups/${groupId}/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getSignedAuthHeaders(`attachment:${groupId.toLowerCase()}`)),
    },
    body: JSON.stringify({
      filename: 'dosya',
      mimeType: 'application/octet-stream',
      sizeBytes: sealed.length,
      totalChunks: chunks.length,
      chunks,
    }),
  });
  if (!response.ok) throw new Error('Görsel yüklenemedi.');
  const { attachment: shell } = (await response.json()) as { attachment: Attachment };
  return { shell, inner: { ...attachment, id: shell.id, url: withFileKey(shell.url, key) } };
}

/** A message that is sent again must not upload its pictures again. */
const uploads = new WeakMap<Attachment[], Promise<SealedFile[]>>();

function uploadAll(groupId: string, attachments: Attachment[]): Promise<SealedFile[]> {
  const known = uploads.get(attachments);
  if (known) return known;
  const started = Promise.all(attachments.map((a) => upload(groupId, a))).catch((err: unknown) => {
    console.warn('A picture could not be uploaded:', err);
    uploads.delete(attachments);
    throw new Error('Görsel yüklenemedi.');
  });
  uploads.set(attachments, started);
  return started;
}

async function seal(request: SealRequest): Promise<string | null> {
  const content = await window.echoApi.e2ee.seal(request);
  if (content !== null && !isSealed(content)) throw new Error('Mesaj şifrelemek için çok uzun.');
  return content;
}

async function sealWhenKeyArrives(request: SealRequest, askForNew: () => void): Promise<string> {
  for (let checks = 0; checks < MAX_KEY_CHECKS; checks++) {
    const content = await seal(request);
    if (content) return content;
    if (checks === NEW_KEY_AFTER_CHECKS) askForNew();
    await new Promise((resolve) => setTimeout(resolve, KEY_CHECK_MS));
  }
  throw new Error(NO_GROUP_KEY);
}

export interface GroupDraft {
  groupId: string;
  channelId: string;
  authorId: string;
  text: string;
  attachments: Attachment[];
  quote?: string;
  poll?: PollDraft;
}

/** The outside of a message, which the server sees, and its encrypted inside. */
export async function sealForGroupChat(
  draft: GroupDraft,
  askForNewKey: () => void,
): Promise<{ content: string; attachments: Attachment[]; poll?: PollDraft }> {
  const { groupId, channelId, authorId, text, quote, poll } = draft;
  const files = await uploadAll(groupId, draft.attachments);
  const body: SealedBodyInput = {
    text: poll ? '' : text,
    attachments: files.map((f) => f.inner),
    quote,
    ...(poll && { poll: { question: poll.question, answers: poll.answers } }),
  };
  const place = { kind: 'group', groupId, channelId, authorId } as const;
  return {
    content: await sealWhenKeyArrives({ place, body }, askForNewKey),
    attachments: files.flatMap(({ shell }) => shell ?? []),
    // The server counts votes without knowing what they are about.
    ...(poll && {
      poll: { ...poll, question: 'Anket', answers: poll.answers.map((_, i) => String(i + 1)) },
    }),
  };
}

export async function sealForPeer(
  fromUserId: string,
  toUserId: string,
  text: string,
): Promise<string> {
  const peerPubkey = await findPublicKey(toUserId);
  const content =
    peerPubkey &&
    (await seal({ place: { kind: 'dm', fromUserId, toUserId }, body: { text }, peerPubkey }));
  if (!content) throw new Error(NO_PERSON_KEY);
  return content;
}
