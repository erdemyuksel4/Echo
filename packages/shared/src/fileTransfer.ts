import { z } from 'zod';

/** Files travel and are checked in pieces of this size, so none is ever in memory as a whole. */
export const FILE_PIECE_BYTES = 4 * 1024 * 1024;
/** Larger files never use the relay servers: their monthly quota is shared with voice. */
export const RELAY_MAX_FILE_BYTES = 500 * 1024 * 1024;

export const FileIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
const SizeSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const pieceCount = (size: number): number => Math.ceil(size / FILE_PIECE_BYTES);

export const pieceLength = (size: number, index: number): number =>
  Math.max(0, Math.min(FILE_PIECE_BYTES, size - index * FILE_PIECE_BYTES));

/** Why somebody does not get a file, or not yet. */
export const FILE_ANSWERS = ['accepted', 'pending', 'denied', 'gone', 'changed', 'busy'] as const;
export type FileAnswer = (typeof FILE_ANSWERS)[number];

const base = { id: FileIdSchema };
const session = z.string().min(1).max(64);
const sdp = z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(100_000) });
const candidate = z.object({
  candidate: z.string().max(2000),
  sdpMid: z.string().nullish(),
  sdpMLineIndex: z.number().int().nullish(),
  usernameFragment: z.string().nullish(),
});

/** Messages about files between two people; the server only passes them on. */
export const FileSignalSchema = z.discriminatedUnion('type', [
  /** From the receiver: may I have it, or: let us go on. */
  z.object({ type: z.literal('file-ask'), ...base }),
  z.object({ type: z.literal('file-answer'), ...base, answer: z.enum(FILE_ANSWERS) }),
  /** From the owner: I am back, or it is your turn. */
  z.object({ type: z.literal('file-ready'), ...base }),
  z.object({ type: z.literal('file-sdp'), ...base, session, sdp }),
  z.object({ type: z.literal('file-candidate'), ...base, session, candidate }),
  /** From the receiver: paused or cancelled. */
  z.object({ type: z.literal('file-stop'), ...base }),
]);
export type FileSignal = z.infer<typeof FileSignalSchema>;

/**
 * What the server passes on for somebody who may not send files. The owner of a file is the one
 * who accepts and makes the offer; without those no connection between the two comes about.
 */
export function withoutSending(signal: unknown): unknown {
  const parsed = FileSignalSchema.safeParse(signal);
  if (!parsed.success) return null;
  const { data } = parsed;
  if (data.type === 'file-answer') return { ...data, answer: 'denied' };
  const isSending =
    data.type === 'file-ready' || (data.type === 'file-sdp' && data.sdp.type === 'offer');
  return isSending ? null : data;
}

/** Sent before the bytes of every piece. */
export const PieceHeaderSchema = z.object({
  piece: z.number().int().nonnegative(),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
/** From the receiver: how many pieces, from the first on, are safely stored. */
export const PieceRequestSchema = z.object({
  stored: z.number().int().nonnegative(),
  /** The last piece was damaged: send again from `stored` on. */
  isRestart: z.boolean().optional(),
});

export const FileGrantSchema = z.enum(['accepted', 'denied']);
export type FileGrant = z.infer<typeof FileGrantSchema>;

/** A file of ours that others may ask for. Its path stays in the main process. */
export const SharedFileSchema = z.object({
  id: FileIdSchema,
  groupId: z.string().min(1).max(64),
  name: z.string().min(1).max(255),
  size: SizeSchema,
  sharedAt: z.number(),
  /** What we decided, by user id. */
  grants: z.record(z.string(), FileGrantSchema),
});
export type SharedFile = z.infer<typeof SharedFileSchema>;

/** Right after sharing, everybody in the group may take a file without asking. */
export const FREE_SHARE_MS = 5 * 60_000;
export const isFreeToTake = ({ sharedAt }: Pick<SharedFile, 'sharedAt'>, now: number): boolean =>
  now - sharedAt < FREE_SHARE_MS;

export const FileRequestSchema = z.object({
  id: FileIdSchema,
  peerId: z.string().regex(/^[a-z0-9]{1,64}$/i),
  groupId: z.string().min(1).max(64),
  name: z.string().min(1).max(255),
  size: SizeSchema,
});
export type FileRequest = z.infer<typeof FileRequestSchema>;

export const DownloadSchema = FileRequestSchema.extend({
  /** Pieces that are safely on the disk; the next one to fetch. */
  stored: z.number().int().nonnegative(),
  isPaused: z.boolean(),
  isDone: z.boolean(),
  changedAt: z.number(),
});
export type Download = z.infer<typeof DownloadSchema>;

/** What the main process writes down; the paths never leave it. */
export const StoredShareSchema = SharedFileSchema.extend({
  path: z.string(),
  modifiedAt: z.number(),
});
export type StoredShare = z.infer<typeof StoredShareSchema>;
export const StoredSharesSchema = z.array(StoredShareSchema);
export const StoredDownloadSchema = DownloadSchema.extend({ path: z.string() });
export type StoredDownload = z.infer<typeof StoredDownloadSchema>;
export const StoredDownloadsSchema = z.array(StoredDownloadSchema);

/** One download per file and person, however often it is started. */
export const downloadKey = ({ peerId, id }: Pick<FileRequest, 'peerId' | 'id'>): string =>
  `${peerId}:${id}`;

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const MAX_NAME = 150;

/** A name from somebody else, safe to use for a file in the download folder. */
export function safeFileName(name: string): string {
  const last = name.split(/[\\/]/).at(-1) ?? '';
  const cleaned = [...last]
    .map((c) => (c < ' ' || '<>:"|?*'.includes(c) || /\p{Cf}/u.test(c) ? '_' : c))
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '');
  const usable = cleaned === '' ? 'dosya' : RESERVED.test(cleaned) ? `_${cleaned}` : cleaned;
  if (usable.length <= MAX_NAME) return usable;
  // The ending says what the file is, so it is kept.
  const dot = usable.lastIndexOf('.');
  const ending = dot > 0 && usable.length - dot <= 16 ? usable.slice(dot) : '';
  return usable.slice(0, MAX_NAME - ending.length) + ending;
}
