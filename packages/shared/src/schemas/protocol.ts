import { z } from 'zod';
import { AuthPayloadSchema } from './auth';
import { GroupSnapshotSchema, ChannelSchema, GroupMemberSchema } from './group';
import { AttachmentSchema, ContentSchema, DmMessageSchema, MessageSchema } from './message';
import { DmThreadSchema } from './dm';
import { NameStyleSchema } from '../nameStyle';
import { PollDraftSchema } from '../poll';
import { PublicPresenceSchema } from '../presence';

// Standard Envelope
export const WsEnvelopeSchema = z.object({
  v: z.literal(1),
  t: z.string(),
  id: z.string().optional(), // Client nonce
  d: z.unknown(), // Event data payload
});

export type WsEnvelope<T = unknown> = {
  v: 1;
  t: string;
  id?: string;
  d: T;
};

// Client to Server Events
export const WsClientEvents = {
  AUTH: 'auth',
  MSG_SEND: 'msg.send',
  MSG_EDIT: 'msg.edit',
  MSG_DELETE: 'msg.delete',
  REACT_ADD: 'react.add',
  REACT_REMOVE: 'react.remove',
  TYPING: 'typing',
  READ_MARK: 'read.mark',
  CHANNEL_CREATE: 'channel.create',
  CHANNEL_RENAME: 'channel.rename',
  CHANNEL_DELETE: 'channel.delete',
  INVITE_CREATE: 'invite.create',
  HISTORY_FETCH: 'history.fetch',
  THREAD_FETCH: 'thread.fetch',
  PRESENCE_UPDATE: 'presence.update',
  VOICE_JOIN: 'voice.join',
  VOICE_LEAVE: 'voice.leave',
  VOICE_SYNC: 'voice.sync',
  VOICE_SIGNAL: 'voice.signal',
  VOICE_STATE: 'voice.state',
  FILE_SIGNAL: 'file.signal',
  DM_SEND: 'dm.send',
  DM_HISTORY_FETCH: 'dm.history_fetch',
  DM_READ_MARK: 'dm.read_mark',
  SHARE_START: 'share.start',
  SHARE_STOP: 'share.stop',
  SHARE_SIGNAL: 'share.signal',
  SHARE_ANNOTATION_DRAW: 'share.annotation_draw',
  SHARE_ANNOTATION_CLEAR: 'share.annotation_clear',
  SHARE_RC_REQUEST: 'share.rc_request',
  SHARE_RC_RESPONSE: 'share.rc_response',
  SHARE_RC_EVENT: 'share.rc_event',
  SHARE_RC_STOP: 'share.rc_stop',
  MUSIC_ACTION: 'music.action',
  BOT_COMMAND_INVOKE: 'bot.command_invoke',
  BOT_STATE_UPDATE: 'bot.state_update',
  DISCORD_CONFIG_SET: 'discord.config_set',
  DISCORD_SYNC_NOW: 'discord.sync_now',
  GROUP_PHOTO: 'group.photo',
  GROUP_PHOTO_REQUEST: 'group.photo_request',
  DM_DELETE_THREAD: 'dm.delete_thread',
  MEMBER_RENAME: 'member.rename',
  MEMBER_STYLE: 'member.style',
  POLL_VOTE: 'poll.vote',
  POLL_END: 'poll.end',
  KEYS_FETCH: 'keys.fetch',
  KEYS_PUBLISH: 'keys.publish',
  KEYS_SHARE: 'keys.share',
  ROLE_SAVE: 'role.save',
  ROLE_DELETE: 'role.delete',
  MEMBER_ROLE: 'member.role',
  ROLE_EVERYONE: 'role.everyone',
  GROUP_SETTINGS: 'group.settings',
  CHANNEL_ORDER: 'channel.order',
  MEMBER_SILENCE: 'member.silence',
  MEMBER_DISCONNECT: 'member.disconnect',
  BANS_FETCH: 'bans.fetch',
  BAN_REMOVE: 'ban.remove',
} as const;

// Server to Client Events
export const WsServerEvents = {
  AUTH_OK: 'auth.ok',
  ERROR: 'error',
  RATE_LIMITED: 'rate.limited',
  SNAPSHOT: 'snapshot',
  MSG_NEW: 'msg.new',
  MSG_UPDATED: 'msg.updated',
  MSG_DELETED: 'msg.deleted',
  REACT_UPDATED: 'react.updated',
  POLL_UPDATED: 'poll.updated',
  TYPING_USER: 'typing.user',
  CHANNEL_CREATED: 'channel.created',
  CHANNEL_UPDATED: 'channel.updated',
  CHANNEL_DELETED: 'channel.deleted',
  MEMBER_JOINED: 'member.joined',
  MEMBER_UPDATED: 'member.updated',
  PRESENCE_CHANGED: 'presence.changed',
  INVITE_CREATED: 'invite.created',
  HISTORY_DATA: 'history.data',
  THREAD_DATA: 'thread.data',
  VOICE_USER_JOINED: 'voice.user_joined',
  VOICE_USER_LEFT: 'voice.user_left',
  VOICE_SIGNAL: 'voice.signal',
  VOICE_STATE: 'voice.state',
  VOICE_PARTICIPANTS: 'voice.participants',
  GROUP_DELETED: 'group.deleted',
  MEMBER_LEFT: 'member.left',
  FILE_SIGNAL: 'file.signal',
  DM_NEW: 'dm.new',
  DM_READ: 'dm.read',
  DM_THREAD_DELETED: 'dm.thread_deleted',
  DM_SNAPSHOT: 'dm.snapshot',
  SHARE_STARTED: 'share.started',
  SHARE_STOPPED: 'share.stopped',
  SHARE_SIGNAL: 'share.signal',
  SHARE_ACTIVE_LIST: 'share.active_list',
  SHARE_ANNOTATION_DRAW: 'share.annotation_draw',
  SHARE_ANNOTATION_CLEAR: 'share.annotation_clear',
  SHARE_RC_REQUEST: 'share.rc_request',
  SHARE_RC_RESPONSE: 'share.rc_response',
  SHARE_RC_EVENT: 'share.rc_event',
  SHARE_RC_STOP: 'share.rc_stop',
  MUSIC_STATE: 'music.state',
  BOT_COMMAND_INVOKE: 'bot.command_invoke',
  BOT_STATE_UPDATE: 'bot.state_update',
  DISCORD_STATE: 'discord.state',
  DISCORD_CONFIG: 'discord.config',
  GROUP_PHOTO: 'group.photo',
  GROUP_PHOTO_REQUEST: 'group.photo_request',
  APP_UPDATE_AVAILABLE: 'app.update_available',
  KEYS_STATE: 'keys.state',
  KEYS_CHANGED: 'keys.changed',
  ROLES_UPDATED: 'roles.updated',
  GROUP_UPDATED: 'group.updated',
  CHANNEL_ORDER: 'channel.order',
  SILENCES: 'group.silences',
  BANS: 'group.bans',
  VOICE_REMOVED: 'voice.removed',
} as const;

export const ServerAppUpdateAvailablePayloadSchema = z.object({
  version: z.string().min(1).max(32),
  notes: z.string().max(500).optional(),
});
export type ServerAppUpdateAvailablePayload = z.infer<typeof ServerAppUpdateAvailablePayloadSchema>;

// Event Payload Schemas
export const ClientMsgSendPayloadSchema = z
  .object({
    channelId: z.string(),
    content: ContentSchema.default(''),
    attachments: z.array(AttachmentSchema).max(20).default([]),
    replyTo: z.string().nullable().optional(),
    threadId: z.string().nullable().optional(),
    poll: PollDraftSchema.optional(),
  })
  .refine((data) => data.content.trim().length > 0 || data.attachments.length > 0 || data.poll, {
    message: 'Mesaj içeriği veya en az bir dosya/görsel gereklidir',
  });

export const ClientMsgEditPayloadSchema = z.object({
  messageId: z.string(),
  channelId: z.string(),
  content: ContentSchema.refine((content) => content.length > 0),
});

export const ClientMsgDeletePayloadSchema = z.object({
  messageId: z.string(),
  channelId: z.string(),
});

export const ClientReactAddPayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  emoji: z.string().min(1).max(32),
});

export const ClientReactRemovePayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  emoji: z.string().min(1).max(32),
});

export const ServerReactUpdatedPayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  emoji: z.string(),
  reactions: z.record(z.string(), z.array(z.string())),
});

export const ServerMsgUpdatedPayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  content: z.string().optional(),
  editedAt: z.number().nullable().optional(),
  threadCount: z.number().optional(),
  threadLastReplyAt: z.number().nullable().optional(),
});

export const ServerMsgDeletedPayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
});

export const ClientTypingPayloadSchema = z.object({
  channelId: z.string(),
});

export const ClientChannelCreatePayloadSchema = z.object({
  name: z.string().min(1).max(50).trim(),
  type: z.enum(['text', 'voice']),
});

export const ClientChannelRenamePayloadSchema = z.object({
  channelId: z.string(),
  name: z.string().min(1).max(50).trim(),
});

export const ClientChannelDeletePayloadSchema = z.object({
  channelId: z.string(),
});

export const ClientHistoryFetchPayloadSchema = z.object({
  channelId: z.string(),
  before: z.string().optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const ClientThreadFetchPayloadSchema = z.object({
  channelId: z.string(),
  threadId: z.string(),
  before: z.string().optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const ServerThreadDataPayloadSchema = z.object({
  channelId: z.string(),
  threadId: z.string(),
  messages: z.array(MessageSchema),
  hasMore: z.boolean(),
});

export const ServerErrorPayloadSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export const ServerRateLimitedPayloadSchema = z.object({
  retryAfterMs: z.number(),
});

export const ServerTypingPayloadSchema = z.object({
  channelId: z.string(),
  userId: z.string(),
  displayName: z.string(),
});

export const ServerPresencePayloadSchema = z.object({
  userId: z.string(),
  status: z.enum(['online', 'idle', 'offline']),
  presence: PublicPresenceSchema.shape.presence,
});

export const ServerGroupDeletedPayloadSchema = z.object({
  groupId: z.string(),
  /** Set when the group still exists but the receiver is no longer in it. */
  reason: z.enum(['left', 'removed']).optional(),
});
export type ServerGroupDeletedPayload = z.infer<typeof ServerGroupDeletedPayloadSchema>;

export const ServerInviteCreatedPayloadSchema = z.object({ inviteCode: z.string().min(1) });
export type ServerInviteCreatedPayload = z.infer<typeof ServerInviteCreatedPayloadSchema>;

export const ServerMemberLeftPayloadSchema = z.object({
  groupId: z.string(),
  userId: z.string(),
});

export const ClientFileSignalPayloadSchema = z.object({
  targetUserId: z.string(),
  signal: z.unknown(),
});

export const ServerFileSignalPayloadSchema = z.object({
  fromUserId: z.string(),
  signal: z.unknown(),
});

// ── DM Payload Schemas ───────────────────────────────────────────────────────

export const ClientDmSendPayloadSchema = z
  .object({
    toUserId: z.string(),
    content: ContentSchema.default(''),
    /** How the sender's app shows the other person; only names the sender's own conversation. */
    peerName: z.string().trim().min(1).max(32).optional().catch(undefined),
    peerColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional()
      .catch(undefined),
  })
  .refine((d) => d.content.trim().length > 0, {
    message: 'DM içeriği boş olamaz',
  });

export const ClientDmHistoryFetchPayloadSchema = z.object({
  peerId: z.string(),
  before: z.string().optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const ClientDmReadMarkPayloadSchema = z.object({
  peerId: z.string(),
  lastReadId: z.string(),
});

/** Removes a conversation from the sender's own side; the other person keeps theirs. */
export const DmDeleteThreadPayloadSchema = z.object({ peerId: z.string().min(1).max(128) });
export type DmDeleteThreadPayload = z.infer<typeof DmDeleteThreadPayloadSchema>;

export const ClientMemberRenamePayloadSchema = z.object({
  displayName: z.string().trim().min(2).max(32),
});

export const ServerMemberUpdatedPayloadSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  nameStyle: NameStyleSchema.optional(),
});
export type ServerMemberUpdatedPayload = z.infer<typeof ServerMemberUpdatedPayloadSchema>;

export const ServerDmNewPayloadSchema = DmMessageSchema;

export const ServerDmSnapshotPayloadSchema = z.object({
  threads: z.array(DmThreadSchema),
});

export const ServerDmReadPayloadSchema = z.object({
  peerId: z.string(),
  lastReadId: z.string(),
});

export * from './screenshare';
export * from './music';
export * from './discord';

export {
  AuthPayloadSchema,
  GroupSnapshotSchema,
  ChannelSchema,
  GroupMemberSchema,
  MessageSchema,
  AttachmentSchema,
  DmMessageSchema,
  DmThreadSchema,
};
