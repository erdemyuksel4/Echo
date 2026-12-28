import { z } from 'zod';
import { MAX_MESSAGE_LENGTH, MAX_SEALED_LENGTH, isSealed } from '../sealedFormat';
import { POLL_ANSWER_MAX_LENGTH, POLL_MAX_ANSWERS, POLL_QUESTION_MAX_LENGTH } from '../poll';
import { AttachmentSchema } from './message';

/** What is encrypted of a message. The server keeps an empty shell around it. */
export const SealedBodySchema = z.object({
  text: z.string().max(MAX_MESSAGE_LENGTH).default(''),
  /** The key of an encrypted file is the part of its address after `#`. */
  attachments: z.array(AttachmentSchema).max(20).default([]),
  poll: z
    .object({
      question: z.string().min(1).max(POLL_QUESTION_MAX_LENGTH),
      answers: z.array(z.string().min(1).max(POLL_ANSWER_MAX_LENGTH)).max(POLL_MAX_ANSWERS),
    })
    .optional(),
  /** The start of the message this one answers. */
  quote: z.string().max(100).optional(),
});
export type SealedBody = z.infer<typeof SealedBodySchema>;
export type SealedBodyInput = z.input<typeof SealedBodySchema>;

/** Never contains a bar, which separates the parts that a key is bound to. */
const IdSchema = z.string().regex(/^[\w:.-]{1,128}$/);
const UserIdSchema = z.string().regex(/^[a-z2-7]{26}$/);
const PubkeySchema = z.string().regex(/^[0-9a-f]{64}$/i);
const KeyIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
/** 12 bytes of IV, 32 of key and 16 of tag in base64. */
const PacketSchema = z.string().regex(/^[A-Za-z0-9+/]{80}$/);
const EpochSchema = z.number().int().positive().max(1_000_000);
const SealedTextSchema = z.string().max(MAX_SEALED_LENGTH).refine(isSealed);

/** Where a message belongs. It is part of the encryption, so nobody can move it elsewhere. */
export const SealedPlaceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('group'),
    groupId: IdSchema,
    channelId: IdSchema,
    authorId: IdSchema,
  }),
  z.object({ kind: z.literal('dm'), fromUserId: IdSchema, toUserId: IdSchema }),
]);
export type SealedPlace = z.infer<typeof SealedPlaceSchema>;

export const OpenRequestSchema = z
  .array(z.object({ place: SealedPlaceSchema, content: SealedTextSchema }))
  .max(500);
export type OpenRequest = z.infer<typeof OpenRequestSchema>;

/** `peerPubkey` belongs to the other person of a direct conversation. */
export const SealRequestSchema = z.object({
  place: SealedPlaceSchema,
  body: SealedBodySchema,
  peerPubkey: PubkeySchema.optional(),
});
export type SealRequest = z.input<typeof SealRequestSchema>;

export const KeyHolderSchema = z.object({ userId: UserIdSchema, pubkey: PubkeySchema });
export type KeyHolder = z.infer<typeof KeyHolderSchema>;

/** A group key, encrypted by one member for another one. */
export const GroupKeyPacketSchema = z.object({
  keyId: KeyIdSchema,
  epoch: EpochSchema,
  fromPubkey: PubkeySchema,
  packet: PacketSchema,
});
export type GroupKeyPacket = z.infer<typeof GroupKeyPacketSchema>;

export const MissingKeySchema = KeyHolderSchema.extend({ keyId: KeyIdSchema, epoch: EpochSchema });
export type MissingKey = z.infer<typeof MissingKeySchema>;

export const TakeKeysRequestSchema = z.object({
  groupId: IdSchema,
  keys: z.array(GroupKeyPacketSchema),
});
/** What a device remembers: the highest key number it has seen, by account and group. */
export const KeyEpochsSchema = z.record(z.string(), EpochSchema);

export type TakeKeysRequest = z.infer<typeof TakeKeysRequestSchema>;
export const CreateKeyRequestSchema = z.object({
  groupId: IdSchema,
  epoch: EpochSchema,
  holders: z.array(KeyHolderSchema),
});
export type CreateKeyRequest = z.infer<typeof CreateKeyRequestSchema>;
export const ShareKeysRequestSchema = z.object({
  groupId: IdSchema,
  missing: z.array(MissingKeySchema),
});
export type ShareKeysRequest = z.infer<typeof ShareKeysRequestSchema>;

/** `broken` names keys whose packet could not be opened, so that somebody shares them again. */
export const ClientKeysFetchPayloadSchema = z.object({
  broken: z.array(KeyIdSchema).max(100).default([]),
  /** Nobody has passed the current key on to us, so there should be a new one for everybody. */
  needsNew: z.boolean().default(false),
});
export const ClientKeysPublishPayloadSchema = z.object({
  epoch: EpochSchema,
  keyId: KeyIdSchema,
  packets: z
    .array(z.object({ userId: UserIdSchema, packet: PacketSchema }))
    .min(1)
    .max(500),
});
export type ClientKeysPublishPayload = z.infer<typeof ClientKeysPublishPayloadSchema>;
export const ClientKeysSharePayloadSchema = z.object({
  packets: z
    .array(z.object({ keyId: KeyIdSchema, userId: UserIdSchema, packet: PacketSchema }))
    .min(1)
    .max(200),
});
export type ClientKeysSharePayload = z.infer<typeof ClientKeysSharePayloadSchema>;

export const ServerKeysStatePayloadSchema = z.object({
  /** Number of the newest key; 0 when the group has none. */
  epoch: z.number().int().nonnegative(),
  /** The group needs a new key: it has none, or somebody who knows it has left. */
  isStale: z.boolean(),
  /** Everybody who gets a new key; only sent when one is needed. */
  holders: z.array(KeyHolderSchema).default([]),
  keys: z.array(GroupKeyPacketSchema),
  /** Members without a key that the receiver of this has. */
  missing: z.array(MissingKeySchema),
});
export type ServerKeysStatePayload = z.infer<typeof ServerKeysStatePayloadSchema>;
