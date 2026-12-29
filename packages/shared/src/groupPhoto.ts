import { z } from 'zod';
import { bytesToHex, deriveUserId, sha256, verifySignature } from './crypto/identity';

/** Base64 length of 64 KB, the largest picture a group can have. */
export const GROUP_PHOTO_MAX_LENGTH = Math.ceil((64 * 1024) / 3) * 4;
export const GROUP_PHOTO_SIZE = 256;
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

/**
 * A group's picture as members pass it on. The server never stores it, so the signature is
 * what proves to a member that nobody on the way changed it.
 */
export const GroupPhotoSchema = z.object({
  groupId: z.string().min(1).max(64),
  /** Base64 WebP; empty when the picture was removed. */
  image: z
    .string()
    .max(GROUP_PHOTO_MAX_LENGTH)
    .regex(/^(?:UklGR[A-Za-z0-9+/]*={0,2})?$/),
  updatedAt: z.number().int().positive(),
  pubkey: z.string().regex(/^[0-9a-f]{64}$/i),
  sig: z.string().regex(/^[0-9a-f]{128}$/i),
});
export type GroupPhoto = z.infer<typeof GroupPhotoSchema>;

/** Without a target the picture is new and goes to everyone who is online. */
export const ClientGroupPhotoPayloadSchema = z.object({
  targetUserId: z.string().max(128).optional(),
  photo: GroupPhotoSchema,
});

export const ClientGroupPhotoRequestPayloadSchema = z.object({
  targetUserId: z.string().max(128),
  /** Date of the picture the sender already has, 0 for none. */
  knownUpdatedAt: z.number().int().nonnegative(),
});

export const ServerGroupPhotoRequestPayloadSchema = z.object({
  fromUserId: z.string(),
  knownUpdatedAt: z.number().int().nonnegative(),
});

export function buildGroupPhotoPayload(
  photo: Pick<GroupPhoto, 'groupId' | 'image' | 'updatedAt'>,
): string {
  const digest = bytesToHex(sha256(new TextEncoder().encode(photo.image)));
  return `echo-group-photo|${photo.groupId.toLowerCase()}|${photo.updatedAt}|${digest}`;
}

/**
 * True when the owner made this picture, or somebody whose change the server allowed, and not at
 * a date in the future. `allowedSig` is the signature the server noted with the last change.
 */
export function isGroupPhotoAuthentic(
  photo: GroupPhoto,
  groupId: string,
  ownerId: string,
  now: number,
  allowedSig?: string,
): boolean {
  if (photo.groupId.toLowerCase() !== groupId.toLowerCase()) return false;
  if (photo.updatedAt > now + CLOCK_TOLERANCE_MS) return false;
  try {
    if (photo.sig !== allowedSig && deriveUserId(photo.pubkey) !== ownerId) return false;
    return verifySignature(buildGroupPhotoPayload(photo), photo.sig, photo.pubkey);
  } catch {
    return false;
  }
}
