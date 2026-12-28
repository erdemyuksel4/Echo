import { z } from 'zod';
import { PresenceModeSchema } from '../presence';

export const AuthPayloadSchema = z.object({
  userId: z.string().min(10).max(40),
  pubkey: z.string().length(64), // 32 bytes hex
  ts: z.number().int().positive(),
  sig: z.string().length(128), // 64 bytes hex
  /** Stays the same for one installation, so a new connection is known to replace the old one. */
  deviceId: z.string().min(1).max(64).optional(),
  /** The voice channel this device is in right now, when only the connection is new. */
  voiceChannelId: z.string().min(1).max(64).optional(),
  /** A state that this version does not know must not keep anybody out. */
  presence: PresenceModeSchema.optional().catch(undefined),
  appVersion: z.string().max(32).optional().catch(undefined),
});

export type AuthPayload = z.infer<typeof AuthPayloadSchema>;

export const UserProfileSchema = z.object({
  userId: z.string().min(10).max(40),
  displayName: z.string().min(2).max(32).trim(),
  avatarColor: z.string().regex(/^#([0-9a-fA-F]{6})$/),
  createdAt: z.number().int().positive(),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

/** What the desktop app knows about the account stored on this computer. */
export type IdentityState =
  | { status: 'missing' }
  /** There is an account file, but it cannot be read here. */
  | { status: 'damaged' }
  /** `isProtected` is false when the system offers no key store and the key is stored as is. */
  | {
      status: 'ready';
      identity: UserProfile & { publicKeyHex: string };
      isProtected: boolean;
    };

export const CreateGroupRequestSchema = z.preprocess(
  (val: unknown) => {
    if (typeof val === 'object' && val !== null) {
      const obj = val as Record<string, unknown>;
      return {
        ...obj,
        displayName: obj.displayName ?? obj.ownerDisplayName,
        pubkey: obj.pubkey ?? obj.ownerPubkey,
      };
    }
    return val;
  },
  z.object({
    name: z.string().min(2).max(50).trim(),
    displayName: z.string().min(2).max(32).trim(),
    pubkey: z.string().length(64),
    ts: z.number().int().positive(),
    sig: z.string().length(128),
  }),
);

export type CreateGroupRequest = z.infer<typeof CreateGroupRequestSchema>;

export const JoinGroupRequestSchema = z.object({
  inviteCode: z.string().min(4).max(64).trim(),
  displayName: z.string().min(2).max(32).trim(),
  pubkey: z.string().length(64),
  ts: z.number().int().positive(),
  sig: z.string().length(128),
});

export type JoinGroupRequest = z.infer<typeof JoinGroupRequestSchema>;
