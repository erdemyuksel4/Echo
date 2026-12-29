import { z } from 'zod';

export const GROUP_DESCRIPTION_MAX_LENGTH = 200;
export const SLOW_MODE_SECONDS = [0, 5, 10, 30, 60, 300] as const;
export const SILENCE_MINUTES = [10, 60, 24 * 60, 7 * 24 * 60] as const;

/** Where new members are greeted: a channel, the default one, or nowhere. */
export const WELCOME_DEFAULT = 'default';
export const WELCOME_OFF = 'off';

const Fields = {
  description: z.string().trim().max(GROUP_DESCRIPTION_MAX_LENGTH),
  /** Time that everybody waits between two messages. */
  slowModeSeconds: z.number().int().min(0).max(3600),
  welcome: z.string().min(1).max(40),
  /** The invite code stays, but nobody new gets in. */
  isJoinPaused: z.boolean(),
};

export const GroupSettingsSchema = z.object({
  description: Fields.description.default(''),
  slowModeSeconds: Fields.slowModeSeconds.default(0),
  welcome: Fields.welcome.default(WELCOME_DEFAULT),
  isJoinPaused: Fields.isJoinPaused.default(false),
});
export type GroupSettings = z.infer<typeof GroupSettingsSchema>;
export const DEFAULT_GROUP_SETTINGS: GroupSettings = GroupSettingsSchema.parse({});

/** Only what changes is sent. */
export const ClientGroupSettingsPayloadSchema = z
  .object({ name: z.string().trim().min(2).max(50), ...Fields })
  .partial();
export type ClientGroupSettingsPayload = z.infer<typeof ClientGroupSettingsPayloadSchema>;

export const ServerGroupUpdatedPayloadSchema = z.object({
  name: z.string(),
  settings: GroupSettingsSchema,
  /** Signature of the picture that was last set with permission. */
  photoSig: z.string().optional(),
});

export const ChannelOrderPayloadSchema = z.object({
  channelIds: z.array(z.string().min(1).max(64)).min(1).max(200),
});

const UserIdSchema = z.string().min(1).max(64);
export const MemberTargetPayloadSchema = z.object({ userId: UserIdSchema });
export const ClientMemberSilencePayloadSchema = z.object({
  userId: UserIdSchema,
  /** 0 lets the person write again. */
  minutes: z
    .number()
    .int()
    .min(0)
    .max(28 * 24 * 60),
});

/** Until when somebody may not write, by user id. */
export const SilencesSchema = z.record(z.string(), z.number());
export type Silences = z.infer<typeof SilencesSchema>;
export const ServerSilencesPayloadSchema = z.object({ silences: SilencesSchema });

export const BanSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  bannedAt: z.number(),
});
export type Ban = z.infer<typeof BanSchema>;
export const ServerBansPayloadSchema = z.object({ bans: z.array(BanSchema) });

export const ServerVoiceRemovedPayloadSchema = z.object({ channelId: z.string() });
