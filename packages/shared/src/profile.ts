import { z } from 'zod';
import { bytesToHex, deriveUserId, sha256, verifySignature } from './crypto/identity';

/** GIFs stay as they are, in profiles and in messages; other pictures are made smaller. */
export const GIF_MAX_BYTES = 5 * 1024 * 1024;

export const PROFILE_ABOUT_MAX_LENGTH = 200;
export const PROFILE_IMAGES = {
  avatar: { width: 256, height: 256, maxBytes: GIF_MAX_BYTES },
  background: { width: 600, height: 240, maxBytes: GIF_MAX_BYTES },
} as const;
export type ProfileImageKind = keyof typeof PROFILE_IMAGES;

const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_KNOWN_PROFILES = 500;

const imageSchema = (maxBytes: number) =>
  z.object({
    type: z.enum(['image/webp', 'image/gif']),
    size: z.number().int().positive().max(maxBytes),
    /** SHA-256 of the file, which travels next to the profile. */
    hash: z.string().regex(/^[0-9a-f]{64}$/),
  });

/**
 * What a person shows about themselves. No server has a copy: devices pass it on, so the
 * owner's signature is what proves that nobody changed it on the way.
 */
export const ProfileSchema = z.object({
  userId: z.string().min(1).max(128),
  name: z.string().trim().min(2).max(32),
  about: z.string().max(PROFILE_ABOUT_MAX_LENGTH),
  avatar: imageSchema(PROFILE_IMAGES.avatar.maxBytes).nullable(),
  background: imageSchema(PROFILE_IMAGES.background.maxBytes).nullable(),
  updatedAt: z.number().int().positive(),
  pubkey: z.string().regex(/^[0-9a-f]{64}$/i),
  sig: z.string().regex(/^[0-9a-f]{128}$/i),
});
export type Profile = z.infer<typeof ProfileSchema>;
export type ProfileContent = Omit<Profile, 'pubkey' | 'sig'>;
export type ProfileImage = NonNullable<Profile['avatar']>;

export function hashProfileFile(bytes: Uint8Array): string {
  return bytesToHex(sha256(bytes));
}

export function buildProfilePayload(profile: ProfileContent): string {
  const image = (value: ProfileImage | null): string =>
    value ? `${value.type}:${value.size}:${value.hash}` : '-';
  const text = JSON.stringify([profile.name, profile.about]);
  const digest = bytesToHex(sha256(new TextEncoder().encode(text)));
  return [
    'echo-profile',
    profile.userId,
    profile.updatedAt,
    digest,
    image(profile.avatar),
    image(profile.background),
  ].join('|');
}

/** True when the person really made this profile, and not at a date in the future. */
export function isProfileAuthentic(profile: Profile, now: number): boolean {
  if (profile.updatedAt > now + CLOCK_TOLERANCE_MS) return false;
  try {
    if (deriveUserId(profile.pubkey) !== profile.userId) return false;
    return verifySignature(buildProfilePayload(profile), profile.sig, profile.pubkey);
  } catch {
    return false;
  }
}

export function isProfileFileAuthentic(image: ProfileImage, bytes: Uint8Array): boolean {
  return bytes.length === image.size && hashProfileFile(bytes) === image.hash;
}

const TransferIdSchema = z.string().min(1).max(64);

/** Messages between two members' devices; the server only hands them over. */
export const ProfileSignalSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('profile-have'),
    /** Date of every profile the sender has, by user id. */
    known: z
      .record(z.string().max(128), z.number().int().positive())
      .refine((known) => Object.keys(known).length <= MAX_KNOWN_PROFILES),
    isReply: z.boolean(),
  }),
  z.object({
    type: z.literal('profile-request'),
    transferId: TransferIdSchema,
    userId: z.string().max(128),
  }),
  z.object({ type: z.literal('profile-offer'), transferId: TransferIdSchema, sdp: z.string() }),
  z.object({ type: z.literal('profile-answer'), transferId: TransferIdSchema, sdp: z.string() }),
  z.object({
    type: z.literal('profile-candidate'),
    transferId: TransferIdSchema,
    candidate: z.object({
      candidate: z.string().max(2000),
      sdpMid: z.string().nullable().optional(),
      sdpMLineIndex: z.number().nullable().optional(),
    }),
  }),
]);
export type ProfileSignal = z.infer<typeof ProfileSignalSchema>;

/** People whose profile may stay on this device: ourselves, group members and friends in DMs. */
export function peopleToRemember(
  myUserId: string,
  groupMembers: Record<string, string[]>,
  directPeerIds: string[],
): Set<string> {
  return new Set([myUserId, ...Object.values(groupMembers).flat(), ...directPeerIds]);
}
