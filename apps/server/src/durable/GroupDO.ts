import { DurableObject } from 'cloudflare:workers';
import { ulid } from 'ulidx';
import {
  verifySignature,
  buildAuthPayload,
  deriveUserId,
  WsEnvelope,
  WsClientEvents,
  WsServerEvents,
  AuthPayloadSchema,
  ClientMsgSendPayloadSchema,
  ClientMsgEditPayloadSchema,
  ClientMsgDeletePayloadSchema,
  ClientReactAddPayloadSchema,
  ClientReactRemovePayloadSchema,
  ClientChannelCreatePayloadSchema,
  ClientChannelRenamePayloadSchema,
  ClientChannelDeletePayloadSchema,
  ClientHistoryFetchPayloadSchema,
  ClientThreadFetchPayloadSchema,
  ClientTypingPayloadSchema,
  ClientVoiceJoinPayloadSchema,
  ClientVoiceLeavePayloadSchema,
  ClientVoiceSignalPayloadSchema,
  ClientVoiceStatePayloadSchema,
  type ServerVoiceParticipantsPayload,
  ClientFileSignalPayloadSchema,
  ClientMemberRenamePayloadSchema,
  ClientPollEndPayloadSchema,
  ClientPresencePayloadSchema,
  ClientKeysFetchPayloadSchema,
  ClientKeysPublishPayloadSchema,
  ClientKeysSharePayloadSchema,
  type KeyHolder,
  publicPresence,
  type PresenceMode,
  type PublicPresence,
  ClientPollVotePayloadSchema,
  ClientRoleSavePayloadSchema,
  isTooOld,
  ClientRoleDeletePayloadSchema,
  ClientMemberRolePayloadSchema,
  ClientEveryonePayloadSchema,
  ClientGroupSettingsPayloadSchema,
  ClientMemberSilencePayloadSchema,
  ChannelOrderPayloadSchema,
  MemberTargetPayloadSchema,
  WELCOME_DEFAULT,
  type Permission,
  NameStyleSchema,
  isSealed,
  pollText,
  AttachmentUploadRequestSchema,
  ClientShareStartPayloadSchema,
  ClientShareStopPayloadSchema,
  ClientShareSignalPayloadSchema,
  ClientAnnotationDrawPayloadSchema,
  ClientAnnotationClearPayloadSchema,
  ClientRemoteControlRequestPayloadSchema,
  ClientRemoteControlResponsePayloadSchema,
  ClientRemoteControlEventPayloadSchema,
  ClientRemoteControlStopPayloadSchema,
  type VoiceParticipant,
  type ScreenShareState,
  type GroupSnapshot,
  type Channel,
  type NameStyle,
  type GroupMember,
  type Attachment,
  MAX_MUSIC_QUEUE,
  MusicActionSchema,
  type MusicPlaybackState,
  withoutSending,
} from '@echo/shared';
import type { Env } from '../index';
import { purgeDiscordMessages } from './discordPurge';
import { hideDiscordChannels } from './discordChannels';
import { isWriting, readableByOldApps, UPDATE_REQUIRED } from './outdatedApps';
import { RoleStore } from './roleStore';
import { GroupSettingsStore, neededFor } from './groupSettings';
import { KeyStore } from './keyStore';
import { EventLimiter, routeGroupPhoto, routeGroupPhotoRequest } from './groupPhoto';
import {
  countInviteUse,
  createInvite,
  currentInvite,
  isInviteUsable,
  renewInvite,
  replaceGuessableInvites,
} from './invites';
import { makeRoom, measureUpload, readAttachment, storeAttachment } from './attachments';
import { MessageStore } from './messageStore';
import { parseEnvelope } from './envelope';
import { EventRates } from './rateLimits';
import { firstRow, runOnce } from './sql';
import { VoiceCalls } from './voiceCalls';
import { findReplaced, isPlaceHeld } from './voicePlaces';
import {
  addToQueue,
  loadMusicStates,
  pickMusicHost,
  routeVoiceSignal,
  saveMusicState,
} from './musicBot';

interface WsSessionAttachment {
  userId: string;
  displayName: string;
  role: 'owner' | 'admin' | 'member';
  authenticated: boolean;
  lastMessageTime: number;
  messageCountWindow: number;
  deviceId?: string;
  presence?: PresenceMode;
  /** This app knows no encryption; see `outdatedApps`. */
  isOutdated?: boolean;
  /** Set while this connection holds a place in a voice channel. */
  voiceChannelId?: string;
  /** Set while this connection shares its screen in that channel. */
  share?: Pick<ScreenShareState, 'quality' | 'mode' | 'hasAudio'>;
}

/** Songs waiting in one channel; the whole list goes to everybody on every change. */

interface SqlChannelRow {
  id: string;
  name: string;
  type: 'text' | 'voice';
  position: number;
  created_at: number;
}

interface SqlMemberRow {
  user_id: string;
  display_name: string;
  pubkey: string;
  role: 'owner' | 'admin' | 'member';
  joined_at: number;
  banned: number;
  name_style: string | null;
}

/** What the others see of a person. */
function presenceIn(connections: WsSessionAttachment[], userId: string): PublicPresence {
  const own = connections.filter((c) => c.authenticated && c.userId === userId);
  return publicPresence(own.map((c) => c.presence));
}

function parseNameStyle(stored: unknown): NameStyle | undefined {
  return typeof stored === 'string' ? NameStyleSchema.parse(JSON.parse(stored)) : undefined;
}

export class GroupDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private typingMap: Map<string, number> = new Map(); // userId -> lastTypingTimestamp
  private voiceRooms: Map<string, Map<string, VoiceParticipant>> = new Map(); // channelId -> (userId -> participant)
  private userVoiceChannel: Map<string, string> = new Map(); // userId -> channelId
  private readonly rates = new EventRates();
  private readonly photoLimiter = new EventLimiter(30, 60_000);
  private readonly renameLimiter = new EventLimiter(10, 60_000);
  private readonly styleLimiter = new EventLimiter(20, 60_000);
  private readonly presenceLimiter = new EventLimiter(20, 60_000);
  private musicStates: Map<string, MusicPlaybackState> = new Map(); // channelId -> MusicPlaybackState
  private readonly messages: MessageStore;
  private readonly keys: KeyStore;
  private readonly roles: RoleStore;
  private readonly settings: GroupSettingsStore;
  private readonly voiceCalls: VoiceCalls;
  /** An object starts for any address somebody makes up; only real groups may store anything. */
  private exists = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = this.ctx.storage.sql;
    this.messages = new MessageStore(this.sql);
    this.keys = new KeyStore(this.sql);
    this.roles = new RoleStore(this.sql);
    this.settings = new GroupSettingsStore(this.sql);
    this.voiceCalls = new VoiceCalls(this.sql);
    this.exists = this.hasGroup();
    if (this.exists) {
      this.initDatabase();
      this.musicStates = loadMusicStates(this.sql);
    }

    // Auto respond to 'ping' with 'pong'
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private hasGroup(): boolean {
    const table = this.sql.exec(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'group_meta'`,
    );
    return (
      firstRow(table) !== null &&
      firstRow(this.sql.exec(`SELECT id FROM group_meta LIMIT 1`)) !== null
    );
  }

  private groupId(): string {
    return String(firstRow(this.sql.exec(`SELECT id FROM group_meta LIMIT 1`))?.id ?? '');
  }

  private isMember(userId: string | null): boolean {
    const row = this.sql.exec(
      `SELECT user_id FROM members WHERE user_id = ? AND banned = 0`,
      userId ?? '',
    );
    return firstRow(row) !== null;
  }

  private initDatabase(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS group_meta (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        owner_id TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS members (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        pubkey TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('owner', 'admin', 'member')),
        joined_at INTEGER NOT NULL,
        banned INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS channels (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('text', 'voice')),
        position INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        content TEXT NOT NULL,
        reply_to TEXT,
        created_at INTEGER NOT NULL,
        edited_at INTEGER,
        deleted INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_messages_chan_id ON messages (channel_id, id);

      CREATE TABLE IF NOT EXISTS invites (
        code TEXT PRIMARY KEY,
        secret_hash TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER,
        max_uses INTEGER,
        uses INTEGER NOT NULL DEFAULT 0,
        revoked INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS reactions (
        message_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        emoji TEXT NOT NULL,
        PRIMARY KEY(message_id, user_id, emoji)
      );

      CREATE INDEX IF NOT EXISTS idx_reactions_msg ON reactions (message_id);

      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        total_chunks INTEGER NOT NULL,
        uploaded_by TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_attachments_created ON attachments (created_at);

      CREATE TABLE IF NOT EXISTS attachment_chunks (
        attachment_id TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        data_base64 TEXT NOT NULL,
        PRIMARY KEY(attachment_id, chunk_index)
      );

      CREATE TABLE IF NOT EXISTS voice_participants (
        channel_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        muted INTEGER NOT NULL DEFAULT 0,
        deafened INTEGER NOT NULL DEFAULT 0,
        speaking INTEGER NOT NULL DEFAULT 0,
        camera INTEGER NOT NULL DEFAULT 0,
        is_bot INTEGER NOT NULL DEFAULT 0,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY(channel_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS music_states (
        channel_id TEXT PRIMARY KEY,
        state TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS discord_channel_mappings (
        echo_channel_id TEXT PRIMARY KEY,
        discord_channel_id TEXT NOT NULL,
        last_discord_msg_id TEXT,
        oldest_discord_msg_id TEXT,
        has_more_discord INTEGER DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS discord_config (
        guild_id TEXT PRIMARY KEY,
        echo_channel_id TEXT,
        webhook_url TEXT,
        bot_token TEXT,
        discord_channel_id TEXT,
        last_discord_msg_id TEXT,
        sync_all_channels INTEGER DEFAULT 1,
        enabled INTEGER NOT NULL DEFAULT 1
      );
    `);

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN reply_to_author_name TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN reply_to_content TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN attachments_json TEXT DEFAULT '[]'`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN external_source TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN external_avatar_url TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE channels ADD COLUMN discord_channel_id TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE discord_config ADD COLUMN sync_all_channels INTEGER DEFAULT 1`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE discord_channel_mappings ADD COLUMN oldest_discord_msg_id TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE discord_channel_mappings ADD COLUMN webhook_url TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(
        `ALTER TABLE discord_channel_mappings ADD COLUMN has_more_discord INTEGER DEFAULT 1`,
      );
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN discord_message_id TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_discord_id ON messages (discord_message_id) WHERE discord_message_id IS NOT NULL`,
      );
    } catch {
      // Index already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN thread_id TEXT`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN thread_count INTEGER DEFAULT 0`);
    } catch {
      // Column already exists
    }

    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN thread_last_reply_at INTEGER`);
    } catch {
      // Column already exists
    }

    // Discord messages are no longer imported; remove the copies stored by older versions
    try {
      const removed = this.ctx.storage.transactionSync(() =>
        purgeDiscordMessages(this.sql, Date.now()),
      );
      if (removed > 0) {
        console.log(`[Discord Purge] Removed ${removed} imported messages`);
      }
    } catch (err) {
      // Rolled back; retried the next time this object starts
      console.error('[Discord Purge] Failed:', err);
    }

    try {
      this.sql.exec(`ALTER TABLE channels ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0`);
    } catch {
      // Column already exists
    }

    // The Discord bridge was removed; hide the channels it had created
    try {
      const hidden = this.ctx.storage.transactionSync(() =>
        hideDiscordChannels(this.sql, Date.now()),
      );
      if (hidden > 0) {
        console.log(`[Discord Cleanup] Hid ${hidden} channels`);
      }
    } catch (err) {
      // Rolled back; retried the next time this object starts
      console.error('[Discord Cleanup] Failed:', err);
    }

    try {
      this.sql.exec(`ALTER TABLE members ADD COLUMN name_style TEXT`);
    } catch {
      // Column already exists
    }

    this.messages.prepare();
    this.keys.prepare();
    this.roles.prepare();
    this.settings.prepare();
    this.voiceCalls.prepare();

    try {
      this.ctx.storage.transactionSync(() => {
        const now = Date.now();
        replaceGuessableInvites(this.sql, now);
        // Groups from before voice channels get one, but a deleted one does not come back.
        runOnce(this.sql, 'default-voice-channel', now, () => {
          if (firstRow(this.sql.exec(`SELECT id FROM channels WHERE type = 'voice' LIMIT 1`)))
            return;
          if (!firstRow(this.sql.exec(`SELECT id FROM group_meta LIMIT 1`))) return;
          this.sql.exec(
            `INSERT INTO channels (id, name, type, position, created_at) VALUES (?, 'Genel Ses', 'voice', 1, ?)`,
            ulid(),
            now,
          );
        });
      });
    } catch (err) {
      // Rolled back; retried the next time this object starts
      console.error('[Group Migration] Failed:', err);
    }

    // Schedule 24-hour cleanup alarm if not scheduled
    this.ctx.storage
      .getAlarm()
      .then((scheduled) => {
        if (!scheduled) {
          this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
        }
      })
      .catch(() => {});
  }

  async alarm(): Promise<void> {
    if (!this.exists) {
      // Left by an address that was never a group, or by a deleted one
      await this.ctx.storage.deleteAll();
      return;
    }
    const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
    this.sql.exec(`DELETE FROM messages WHERE created_at < ?`, ninetyDaysAgo);
    this.sql.exec(`DELETE FROM reactions WHERE message_id NOT IN (SELECT id FROM messages)`);
    this.messages.polls.eraseOrphans();
    this.sql.exec(
      `DELETE FROM attachment_chunks WHERE attachment_id IN (SELECT id FROM attachments WHERE created_at < ?)`,
      ninetyDaysAgo,
    );
    this.sql.exec(`DELETE FROM attachments WHERE created_at < ?`, ninetyDaysAgo);
    this.keys.removeUnused(ninetyDaysAgo);
    await this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/websocket') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected Upgrade: websocket', { status: 426 });
      }

      const webSocketPair = new WebSocketPair();
      const client = webSocketPair[0];
      const server = webSocketPair[1];

      // Hibernate websocket
      this.ctx.acceptWebSocket(server);

      // Attach unauthenticated session
      const attachment: WsSessionAttachment = {
        userId: '',
        displayName: '',
        role: 'member',
        authenticated: false,
        lastMessageTime: Date.now(),
        messageCountWindow: 0,
      };
      server.serializeAttachment(attachment);

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/internal/init' && request.method === 'POST') {
      if (this.exists) return Response.json({ error: 'Grup zaten var' }, { status: 409 });
      this.initDatabase();
      const body = (await request.json()) as {
        groupId: string;
        name: string;
        ownerId: string;
        ownerPubkey: string;
        ownerDisplayName: string;
      };

      const now = Date.now();
      this.sql.exec(
        `INSERT OR REPLACE INTO group_meta (id, name, created_at, owner_id) VALUES (?, ?, ?, ?)`,
        body.groupId,
        body.name,
        now,
        body.ownerId,
      );

      this.sql.exec(
        `INSERT OR REPLACE INTO members (user_id, display_name, pubkey, role, joined_at, banned) VALUES (?, ?, ?, 'owner', ?, 0)`,
        body.ownerId,
        body.ownerDisplayName,
        body.ownerPubkey,
        now,
      );

      // Default #genel text channel
      const chanId = ulid();
      this.sql.exec(
        `INSERT INTO channels (id, name, type, position, created_at) VALUES (?, 'genel', 'text', 0, ?)`,
        chanId,
        now,
      );

      // Default voice channel
      const voiceChanId = ulid();
      this.sql.exec(
        `INSERT INTO channels (id, name, type, position, created_at) VALUES (?, 'Genel Ses', 'voice', 1, ?)`,
        voiceChanId,
        now + 1,
      );

      const inviteCode = createInvite(this.sql, body.groupId, body.ownerId, now);
      this.exists = true;

      return Response.json({ success: true, groupId: body.groupId, defaultInviteCode: inviteCode });
    }

    if (!this.exists) {
      return Response.json({ error: 'Grup bulunamadı' }, { status: 404 });
    }

    if (url.pathname === '/internal/join' && request.method === 'POST') {
      const body = (await request.json()) as {
        inviteCode: string;
        userId: string;
        displayName: string;
        pubkey: string;
      };

      const now = Date.now();
      if (!isInviteUsable(this.sql, body.inviteCode, now)) {
        return Response.json({ error: 'Geçersiz veya süresi dolmuş davet kodu' }, { status: 400 });
      }
      // Using the code again, for example on a second device, changes nothing for the others.
      if (this.isMember(body.userId)) {
        return Response.json({ success: true, snapshot: this.snapshotFor(body.userId) });
      }
      if (this.settings.isBanned(body.userId)) {
        return Response.json({ error: 'Bu gruba girişin yasaklandı' }, { status: 403 });
      }
      const { isJoinPaused, welcome } = this.settings.read();
      if (isJoinPaused) {
        return Response.json({ error: 'Bu grup şu an yeni üye almıyor' }, { status: 403 });
      }
      // Add or update member
      this.sql.exec(
        `INSERT OR IGNORE INTO members (user_id, display_name, pubkey, role, joined_at, banned) VALUES (?, ?, ?, 'member', ?, 0)`,
        body.userId,
        body.displayName,
        body.pubkey,
        now,
      );

      countInviteUse(this.sql, body.inviteCode);

      // 1. Broadcast member.joined to all connected sockets
      const newMember: GroupMember = {
        userId: body.userId,
        displayName: body.displayName,
        pubkey: body.pubkey,
        role: 'member',
        joinedAt: now,
        banned: false,
        status: 'online',
      };
      this.broadcast(WsServerEvents.MEMBER_JOINED, newMember);

      // 2. Insert welcome system message in #genel and broadcast msg.new
      const greetedIn = firstRow(
        welcome === WELCOME_DEFAULT
          ? this.sql.exec(`SELECT id FROM channels WHERE name = 'genel' AND type = 'text' LIMIT 1`)
          : this.sql.exec(`SELECT id FROM channels WHERE id = ? AND type = 'text'`, welcome),
      );
      const genelChanId = greetedIn && String(greetedIn.id);
      if (genelChanId) {
        const welcomeMsg = this.messages.add({
          id: ulid(),
          channelId: genelChanId,
          authorId: 'system',
          authorName: 'Echo Sistemi',
          content: `🎉 **${body.displayName}** gruba katıldı. Hoş geldin!`,
          attachments: [],
          replyTo: null,
          threadId: null,
          createdAt: now,
        });
        this.broadcast(WsServerEvents.MSG_NEW, welcomeMsg);
      }

      return Response.json({ success: true, snapshot: this.snapshotFor(body.userId) });
    }

    if (url.pathname === '/internal/invite' && request.method === 'GET') {
      if (!this.isMember(url.searchParams.get('userId'))) {
        return Response.json({ error: 'Bu grubun üyesi değilsiniz' }, { status: 403 });
      }
      if (!this.maySeeInvite(url.searchParams.get('userId') ?? '')) {
        return Response.json({ error: 'Davet etme yetkiniz yok' }, { status: 403 });
      }
      return Response.json({ inviteCode: this.getGroupSnapshot().inviteCode });
    }

    if (url.pathname === '/internal/invite/renew' && request.method === 'POST') {
      const { userId } = (await request.json()) as { userId: string };
      if (!this.roles.can(userId, 'manageGroup')) {
        return Response.json({ error: 'Kodu yenileme yetkiniz yok' }, { status: 403 });
      }
      return Response.json({ inviteCode: this.replaceInvite(userId) });
    }

    if (url.pathname === '/internal/members/remove' && request.method === 'POST') {
      const { userId, targetUserId, isBan } = (await request.json()) as {
        userId: string;
        targetUserId: string;
        isBan?: boolean;
      };
      const permission = isBan ? 'banMembers' : 'kickMembers';
      if (!this.roles.can(userId, permission)) {
        return Response.json({ error: 'Üye çıkarma yetkiniz yok' }, { status: 403 });
      }
      if (!this.isMember(targetUserId)) {
        return Response.json({ error: 'Bu kişi grubun üyesi değil' }, { status: 404 });
      }
      if (!this.roles.canActOn(userId, targetUserId, permission)) {
        return Response.json({ error: 'Bu kişiyi çıkarma yetkiniz yok' }, { status: 403 });
      }
      if (isBan) {
        const row = firstRow(
          this.sql.exec(`SELECT display_name FROM members WHERE user_id = ?`, targetUserId),
        );
        this.settings.ban(targetUserId, String(row?.display_name ?? ''), userId, Date.now());
      }
      this.dropMember(targetUserId, 'removed');
      // The person knows the old code.
      return Response.json({ inviteCode: this.replaceInvite(userId) });
    }

    if (url.pathname === '/internal/delete' && request.method === 'POST') {
      const { userId } = (await request.json()) as { userId: string };

      const metaRows = [...this.sql.exec(`SELECT * FROM group_meta LIMIT 1`)];
      const meta = metaRows[0] as { id: string; name: string; owner_id: string } | undefined;
      if (!meta) {
        return Response.json({ error: 'Grup bulunamadı' }, { status: 404 });
      }

      if (meta.owner_id !== userId) {
        return Response.json({ error: 'Yalnızca grup sahibi grubu silebilir' }, { status: 403 });
      }

      // Collect all member IDs to clean up their UserDO records
      const memberRows = [...this.sql.exec(`SELECT user_id FROM members`)] as { user_id: string }[];
      const memberUserIds = memberRows.map((r) => r.user_id);

      // 1. Broadcast group.deleted to all connected sockets
      this.broadcast(WsServerEvents.GROUP_DELETED, { groupId: meta.id });

      // 2. Close all sockets
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.close(1000, 'Group deleted');
        } catch {
          // ignore
        }
      }

      // 3. Clear all voice room mappings
      this.voiceRooms.clear();
      this.userVoiceChannel.clear();
      this.musicStates.clear();

      // 4. Delete all stored DO data
      this.exists = false;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();

      return Response.json({ success: true, groupId: meta.id, memberUserIds });
    }

    if (url.pathname === '/internal/leave' && request.method === 'POST') {
      const { userId } = (await request.json()) as { userId: string };

      const metaRows = [...this.sql.exec(`SELECT * FROM group_meta LIMIT 1`)];
      const meta = metaRows[0] as { id: string; name: string; owner_id: string } | undefined;
      if (!meta) {
        return Response.json({ error: 'Grup bulunamadı' }, { status: 404 });
      }

      if (meta.owner_id === userId) {
        return Response.json(
          { error: 'Grup sahibi gruptan ayrılamaz, grubu silebilirsiniz' },
          { status: 400 },
        );
      }

      const memberRows = [...this.sql.exec(`SELECT * FROM members WHERE user_id = ?`, userId)] as {
        display_name: string;
      }[];
      if (memberRows.length === 0) {
        return Response.json({ error: 'Bu grubun üyesi değilsiniz' }, { status: 400 });
      }

      const memberDisplayName = memberRows[0]!.display_name;

      this.dropMember(userId, 'left');

      return Response.json({ success: true, groupId: meta.id, displayName: memberDisplayName });
    }

    if (url.pathname === '/internal/attachments/upload' && request.method === 'POST') {
      const rawBody = await request.json();
      const parse = AttachmentUploadRequestSchema.safeParse(rawBody);
      if (!parse.success) {
        return Response.json({ error: 'Geçersiz ek yükleme verisi' }, { status: 400 });
      }

      const body = parse.data;
      const uploadedBy = url.searchParams.get('userId') ?? '';
      if (!this.isMember(uploadedBy)) {
        return Response.json({ error: 'Bu grubun üyesi değilsiniz' }, { status: 403 });
      }
      if (!this.mayWrite(uploadedBy) || !this.roles.can(uploadedBy, 'sendFiles')) {
        return Response.json({ error: 'Bu grupta görsel gönderme yetkin yok' }, { status: 403 });
      }
      const sizeBytes = measureUpload(body);
      if (sizeBytes === null) {
        return Response.json({ error: 'Dosya eksik, bozuk veya çok büyük' }, { status: 400 });
      }

      const attachmentId = ulid();
      this.ctx.storage.transactionSync(() => {
        makeRoom(this.sql, sizeBytes);
        storeAttachment(this.sql, attachmentId, body, sizeBytes, uploadedBy, Date.now());
      });

      const attachmentType: 'image' | 'gif' = body.mimeType === 'image/gif' ? 'gif' : 'image';
      const attachment: Attachment = {
        id: attachmentId,
        name: body.filename,
        size: sizeBytes,
        mimeType: body.mimeType,
        url: `/api/groups/${this.groupId()}/attachments/${attachmentId}`,
        type: attachmentType,
        width: body.width,
        height: body.height,
      };

      return Response.json({
        success: true,
        attachment,
      });
    }

    if (url.pathname.startsWith('/internal/attachments/') && request.method === 'GET') {
      if (!this.isMember(url.searchParams.get('userId'))) {
        return Response.json({ error: 'Bu grubun üyesi değilsiniz' }, { status: 403 });
      }
      return readAttachment(this.sql, url.pathname.replace('/internal/attachments/', ''));
    }

    return new Response('Not Found', { status: 404 });
  }

  private replaceInvite(userId: string): string {
    const inviteCode = this.ctx.storage.transactionSync(() =>
      renewInvite(this.sql, this.groupId(), userId, Date.now()),
    );
    for (const { socket, session } of this.otherSessions()) {
      if (session.authenticated && this.maySeeInvite(session.userId)) {
        this.send(socket, WsServerEvents.INVITE_CREATED, { inviteCode });
      }
    }
    return inviteCode;
  }

  /** The person's own devices forget the group, and everybody else sees them leave. */
  private dropMember(userId: string, reason: 'left' | 'removed'): void {
    const groupId = this.groupId();
    this.ensureVoiceRoomsLoaded();
    const channelId = this.userVoiceChannel.get(userId);
    if (channelId) this.leaveVoiceRoom(userId, channelId);
    this.sql.exec(`DELETE FROM members WHERE user_id = ?`, userId);
    this.keys.memberLeft(userId);
    this.roles.memberLeft(userId);

    this.sendToUser(userId, WsServerEvents.GROUP_DELETED, { groupId, reason });
    for (const { socket, session } of this.otherSessions()) {
      if (session.userId !== userId) continue;
      // Still open for a moment, but it must hear nothing more.
      socket.serializeAttachment({ ...session, authenticated: false, userId: '' });
      try {
        socket.close(4003, 'Not a member');
      } catch {
        // already closed
      }
    }
    this.broadcast(WsServerEvents.MEMBER_LEFT, { groupId, userId });
  }

  private maySeeInvite(userId: string): boolean {
    return this.roles.can(userId, 'inviteMembers') || this.roles.can(userId, 'manageGroup');
  }

  private mayWrite(userId: string): boolean {
    return this.roles.can(userId, 'sendMessages') && !this.settings.isSilenced(userId, Date.now());
  }

  /** Answers with an error when the person lacks the permission. */
  private isAllowed(
    ws: WebSocket,
    userId: string,
    permission: Permission,
    refusal: string,
    id?: string,
  ): boolean {
    if (this.roles.can(userId, permission)) return true;
    this.sendError(ws, 'FORBIDDEN', refusal, id);
    return false;
  }

  private snapshotFor(userId: string): GroupSnapshot {
    const snapshot = this.getGroupSnapshot();
    return this.maySeeInvite(userId) ? snapshot : { ...snapshot, inviteCode: undefined };
  }

  private getGroupSnapshot(): GroupSnapshot {
    const metaRows = [...this.sql.exec(`SELECT * FROM group_meta LIMIT 1`)];
    const meta = metaRows[0] as
      { id: string; name: string; created_at: number; owner_id: string } | undefined;

    const groupMeta = meta
      ? {
          id: meta.id,
          name: meta.name,
          createdAt: meta.created_at,
          ownerId: meta.owner_id,
        }
      : {
          id: 'unknown',
          name: 'Echo Group',
          createdAt: Date.now(),
          ownerId: '',
        };

    const channelsCursor = this.sql.exec(
      `SELECT * FROM channels WHERE hidden = 0 ORDER BY position ASC, created_at ASC`,
    );
    const channels: Channel[] = ([...channelsCursor] as unknown as SqlChannelRow[]).map((r) => ({
      id: r.id,
      groupId: groupMeta.id,
      name: r.name,
      type: r.type,
      position: r.position,
      createdAt: r.created_at,
    }));

    const { roles, memberRoles, everyone } = this.roles.state();
    const membersCursor = this.sql.exec(`SELECT * FROM members WHERE banned = 0`);
    const connections = this.otherSessions().map((o) => o.session);

    const members: GroupMember[] = ([...membersCursor] as unknown as SqlMemberRow[]).map((r) => ({
      userId: r.user_id,
      displayName: r.display_name,
      pubkey: r.pubkey,
      role: r.role,
      joinedAt: r.joined_at,
      banned: Boolean(r.banned),
      ...presenceIn(connections, r.user_id),
      nameStyle: parseNameStyle(r.name_style),
      roleIds: memberRoles[r.user_id],
    }));

    const now = Date.now();
    const inviteCode =
      currentInvite(this.sql, now) ??
      createInvite(this.sql, groupMeta.id, groupMeta.ownerId || 'system', now);

    return {
      group: groupMeta,
      channels,
      members,
      inviteCode,
      runningPolls: this.messages.polls.running(now),
      roles,
      everyone,
      settings: this.settings.read(),
      silences: this.settings.silences(now),
      photoSig: this.settings.photoSig(),
    };
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    if (message === 'ping') {
      try {
        ws.send('pong');
      } catch {
        // ignore
      }
      return;
    }

    const envelope = parseEnvelope(message);
    if (!envelope) {
      this.sendError(ws, 'INVALID_JSON', 'Geçersiz mesaj formatı');
      return;
    }

    const session = ws.deserializeAttachment() as WsSessionAttachment | null;
    if (!session) {
      ws.close(1008, 'Session missing');
      return;
    }
    if (!this.exists) {
      ws.close(4003, 'Group not found');
      return;
    }

    // 1. Unauthenticated handling
    if (!session.authenticated) {
      if (envelope.t !== WsClientEvents.AUTH) {
        this.sendError(ws, 'UNAUTHORIZED', 'Lütfen önce kimlik doğrulaması yapın');
        ws.close(4001, 'Unauthorized');
        return;
      }

      await this.handleAuth(ws, session, envelope);
      return;
    }

    if (session.isOutdated && isWriting(envelope.t)) {
      this.sendError(ws, 'UPDATE_REQUIRED', UPDATE_REQUIRED, envelope.id);
      return;
    }

    // 2. Rate limiting check strictly for chat messages (5 msg/sec token bucket)
    if (envelope.t === WsClientEvents.MSG_SEND) {
      const now = Date.now();
      if (now - session.lastMessageTime < 1000) {
        session.messageCountWindow++;
        if (session.messageCountWindow > 5) {
          this.sendRateLimited(ws, 1000, envelope.id);
          return;
        }
      } else {
        session.lastMessageTime = now;
        session.messageCountWindow = 1;
      }
      ws.serializeAttachment(session);
    }

    if (!this.rates.allows(envelope.t, session.userId, Date.now())) {
      this.sendRateLimited(ws, 10_000, envelope.id);
      return;
    }

    // 3. Event routing
    switch (envelope.t) {
      case WsClientEvents.MSG_SEND:
        this.handleMessageSend(ws, session, envelope);
        break;
      case WsClientEvents.MSG_EDIT:
        this.handleMessageEdit(ws, session, envelope);
        break;
      case WsClientEvents.MSG_DELETE:
        this.handleMessageDelete(ws, session, envelope);
        break;
      case WsClientEvents.REACT_ADD:
        this.handleReactAdd(ws, session, envelope);
        break;
      case WsClientEvents.REACT_REMOVE:
        this.handleReactRemove(ws, session, envelope);
        break;
      case WsClientEvents.HISTORY_FETCH:
        await this.handleHistoryFetch(ws, envelope);
        break;
      case WsClientEvents.THREAD_FETCH:
        this.handleThreadFetch(ws, envelope);
        break;
      case WsClientEvents.TYPING:
        this.handleTyping(session, envelope);
        break;
      case WsClientEvents.CHANNEL_CREATE:
        this.handleChannelCreate(ws, session, envelope);
        break;
      case WsClientEvents.CHANNEL_RENAME:
        this.handleChannelRename(ws, session, envelope);
        break;
      case WsClientEvents.CHANNEL_DELETE:
        this.handleChannelDelete(ws, session, envelope);
        break;
      case WsClientEvents.VOICE_JOIN:
        this.handleVoiceJoin(ws, session, envelope);
        break;
      case WsClientEvents.VOICE_LEAVE:
        this.handleVoiceLeave(session, envelope);
        break;
      case WsClientEvents.VOICE_SIGNAL:
        this.handleVoiceSignal(session, envelope);
        break;
      case WsClientEvents.VOICE_STATE:
        this.handleVoiceState(session, envelope);
        break;
      case WsClientEvents.VOICE_SYNC:
        this.sendAllVoiceParticipants(ws);
        break;
      case WsClientEvents.FILE_SIGNAL:
        this.handleFileSignal(session, envelope);
        break;
      case WsClientEvents.MEMBER_STYLE:
        this.handleMemberStyle(session, envelope);
        break;
      case WsClientEvents.PRESENCE_UPDATE:
        this.handlePresence(ws, session, envelope);
        break;
      case WsClientEvents.KEYS_FETCH:
        this.handleKeysFetch(ws, session, envelope.d);
        break;
      case WsClientEvents.KEYS_PUBLISH:
        this.handleKeysPublish(session, envelope.d);
        break;
      case WsClientEvents.KEYS_SHARE:
        this.handleKeysShare(session, envelope.d);
        break;
      case WsClientEvents.ROLE_SAVE:
      case WsClientEvents.ROLE_DELETE:
      case WsClientEvents.ROLE_EVERYONE:
      case WsClientEvents.MEMBER_ROLE:
        this.handleRoles(ws, session.userId, envelope);
        break;
      case WsClientEvents.GROUP_SETTINGS:
        this.handleGroupSettings(ws, session.userId, envelope.d);
        break;
      case WsClientEvents.CHANNEL_ORDER:
        this.handleChannelOrder(ws, session.userId, envelope.d);
        break;
      case WsClientEvents.MEMBER_SILENCE:
        this.handleMemberSilence(ws, session.userId, envelope.d);
        break;
      case WsClientEvents.MEMBER_DISCONNECT:
        this.handleMemberDisconnect(ws, session.userId, envelope.d);
        break;
      case WsClientEvents.BANS_FETCH:
      case WsClientEvents.BAN_REMOVE:
        this.handleBans(ws, session.userId, envelope);
        break;
      case WsClientEvents.POLL_VOTE:
        this.handlePollVote(ws, session, envelope);
        break;
      case WsClientEvents.POLL_END:
        this.handlePollEnd(ws, session, envelope);
        break;
      case WsClientEvents.MEMBER_RENAME:
        this.handleMemberRename(ws, session, envelope);
        break;
      case WsClientEvents.GROUP_PHOTO:
        this.handleGroupPhoto(session, envelope);
        break;
      case WsClientEvents.GROUP_PHOTO_REQUEST:
        this.handleGroupPhotoRequest(session, envelope);
        break;
      case WsClientEvents.SHARE_START:
        this.handleShareStart(ws, session, envelope);
        break;
      case WsClientEvents.SHARE_STOP:
        this.handleShareStop(session, envelope);
        break;
      case WsClientEvents.SHARE_SIGNAL:
        this.handleShareSignal(session, envelope);
        break;
      case WsClientEvents.SHARE_ANNOTATION_DRAW:
        this.handleShareAnnotationDraw(session, envelope);
        break;
      case WsClientEvents.SHARE_ANNOTATION_CLEAR:
        this.handleShareAnnotationClear(session, envelope);
        break;
      case WsClientEvents.SHARE_RC_REQUEST:
        this.handleRemoteControlRequest(session, envelope);
        break;
      case WsClientEvents.SHARE_RC_RESPONSE:
        this.handleRemoteControlResponse(session, envelope);
        break;
      case WsClientEvents.SHARE_RC_EVENT:
        this.handleRemoteControlEvent(session, envelope);
        break;
      case WsClientEvents.SHARE_RC_STOP:
        this.handleRemoteControlStop(session, envelope);
        break;
      case WsClientEvents.MUSIC_ACTION:
        this.handleMusicAction(ws, session, envelope);
        break;
      default:
        this.sendError(ws, 'UNKNOWN_EVENT', `Bilinmeyen olay: ${envelope.t}`);
        break;
    }
  }

  private async handleAuth(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): Promise<void> {
    const parseRes = AuthPayloadSchema.safeParse(envelope.d);
    if (!parseRes.success) {
      this.sendError(ws, 'AUTH_FAILED', 'Kimlik bilgileri eksik veya geçersiz');
      ws.close(4001, 'Auth schema error');
      return;
    }

    const { userId, pubkey, ts, sig, deviceId, voiceChannelId, presence, appVersion } =
      parseRes.data;

    // Time window check: ±60 seconds
    const now = Date.now();
    if (Math.abs(now - ts) > 60_000) {
      this.sendError(ws, 'AUTH_FAILED', 'İstek zaman aşımına uğramış (zaman damgası farkı > 60sn)');
      ws.close(4001, 'Timestamp skew');
      return;
    }

    // Validate userId derivation from pubkey
    const derived = deriveUserId(pubkey);
    if (derived !== userId) {
      this.sendError(ws, 'AUTH_FAILED', 'Kullanıcı kimliği açık anahtarla eşleşmiyor');
      ws.close(4001, 'UserId mismatch');
      return;
    }

    // Verify Ed25519 signature
    const payload = buildAuthPayload(this.groupId(), ts);

    const isSigValid = verifySignature(payload, sig, pubkey);
    if (!isSigValid) {
      this.sendError(ws, 'AUTH_FAILED', 'İmza doğrulanamadı');
      ws.close(4001, 'Invalid signature');
      return;
    }

    // Check membership in SQLite
    const memberRows = [
      ...this.sql.exec(`SELECT * FROM members WHERE user_id = ? AND banned = 0`, userId),
    ];
    if (memberRows.length === 0) {
      this.sendError(ws, 'NOT_A_MEMBER', 'Bu grubun üyesi değilsiniz');
      ws.close(4003, 'Not a member');
      return;
    }

    const member = memberRows[0] as { display_name: string; role: 'owner' | 'admin' | 'member' };

    session.userId = userId;
    session.displayName = member.display_name;
    session.role = member.role;
    session.authenticated = true;
    session.deviceId = deviceId;
    session.presence = presence;
    session.isOutdated = isTooOld(appVersion, this.env.MIN_APP_VERSION);
    this.takeOverVoicePlace(ws, session, voiceChannelId);
    ws.serializeAttachment(session);

    // Send auth.ok and initial snapshot
    this.send(ws, WsServerEvents.AUTH_OK, { userId, role: member.role });
    const snapshot = this.snapshotFor(userId);
    this.send(ws, WsServerEvents.SNAPSHOT, snapshot);

    // Send active voice participants across all voice channels
    this.sendAllVoiceParticipants(ws);

    this.broadcastPresence(userId);
  }

  private broadcastPresence(userId: string, closing?: WebSocket): void {
    const connections = this.otherSessions(closing).map((o) => o.session);
    this.broadcast(WsServerEvents.PRESENCE_CHANGED, {
      userId,
      ...presenceIn(connections, userId),
    });
  }

  /** Kept with the connection only, so changing it writes nothing to the database. */
  private handlePresence(ws: WebSocket, session: WsSessionAttachment, envelope: WsEnvelope): void {
    if (!this.presenceLimiter.allows(session.userId, Date.now())) return;
    const parsed = ClientPresencePayloadSchema.safeParse(envelope.d);
    if (!parsed.success) return;
    ws.serializeAttachment({ ...session, presence: parsed.data.mode });
    this.broadcastPresence(session.userId);
  }

  private holderOf(userId: string): KeyHolder {
    const row = firstRow(this.sql.exec(`SELECT pubkey FROM members WHERE user_id = ?`, userId));
    return { userId, pubkey: String(row?.pubkey ?? '') };
  }

  private handleKeysFetch(ws: WebSocket, session: WsSessionAttachment, d: unknown): void {
    const parsed = ClientKeysFetchPayloadSchema.safeParse(d ?? {});
    if (!parsed.success) return;
    const { broken, needsNew } = parsed.data;
    if (needsNew) this.keys.replaceFor(session.userId);
    if (broken.length > 0) {
      this.keys.forgetBroken(session.userId, broken);
      this.broadcast(WsServerEvents.KEYS_CHANGED, {});
    }
    this.send(ws, WsServerEvents.KEYS_STATE, this.keys.stateFor(session.userId));
  }

  private handleKeysPublish(session: WsSessionAttachment, d: unknown): void {
    const parsed = ClientKeysPublishPayloadSchema.safeParse(d);
    if (!parsed.success) return;
    const author = this.holderOf(session.userId);
    const isStored = this.ctx.storage.transactionSync(() =>
      this.keys.publish(author, parsed.data, Date.now()),
    );
    if (isStored) this.broadcast(WsServerEvents.KEYS_CHANGED, {});
  }

  private handleKeysShare(session: WsSessionAttachment, d: unknown): void {
    const parsed = ClientKeysSharePayloadSchema.safeParse(d);
    if (!parsed.success) return;
    const author = this.holderOf(session.userId);
    const receivers = this.ctx.storage.transactionSync(() => this.keys.share(author, parsed.data));
    for (const userId of receivers) this.sendToUser(userId, WsServerEvents.KEYS_CHANGED, {});
  }

  /** Everybody's connection state, except that of one connection. */
  private otherSessions(ws?: WebSocket): { socket: WebSocket; session: WsSessionAttachment }[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const session = socket.deserializeAttachment() as WsSessionAttachment | null;
      return socket !== ws && session ? [{ socket, session }] : [];
    });
  }

  /**
   * The previous connection of a device can look open long after the app or the computer was shut
   * down. Its place in a voice channel moves here when the app is still in the channel, and is
   * given up when it is not.
   */
  private takeOverVoicePlace(
    ws: WebSocket,
    session: WsSessionAttachment,
    voiceChannelId: string | undefined,
  ): void {
    const others = this.otherSessions(ws);
    const replaced = findReplaced(
      others.map((o) => o.session),
      session,
    );
    for (const old of replaced) {
      const channelId = old.voiceChannelId;
      if (!channelId) continue;
      if (channelId === voiceChannelId) {
        session.voiceChannelId = channelId;
        session.share = old.share;
        const socket = others.find((o) => o.session === old)?.socket;
        socket?.serializeAttachment({ ...old, voiceChannelId: undefined, share: undefined });
      } else {
        this.leaveVoiceRoom(old.userId, channelId);
      }
    }
  }

  /** Remembers which connection holds a person's place; null when they left the channel. */
  private setVoiceHolder(userId: string, holder: WebSocket | null, channelId: string): void {
    for (const { socket, session } of this.otherSessions()) {
      if (session.userId !== userId) continue;
      const isHolder = socket === holder;
      if (isHolder || session.voiceChannelId === channelId) {
        socket.serializeAttachment({
          ...session,
          voiceChannelId: isHolder ? channelId : undefined,
          share: isHolder && session.voiceChannelId === channelId ? session.share : undefined,
        });
      }
    }
  }

  private ensureVoiceRoomsLoaded(): void {
    if (this.voiceRooms.size > 0) return;

    try {
      const rows = [
        ...this.sql.exec(
          `SELECT channel_id, user_id, display_name, muted, deafened, camera, is_bot FROM voice_participants`,
        ),
      ] as {
        channel_id: string;
        user_id: string;
        display_name: string;
        muted: number;
        deafened: number;
        camera: number;
        is_bot: number;
      }[];

      const connections = this.otherSessions().map((o) => o.session);
      const gone: typeof rows = [];

      for (const row of rows) {
        const isBot = Boolean(row.is_bot) || row.user_id.startsWith('bot-');
        if (!isBot && !isPlaceHeld(connections, row.user_id, row.channel_id)) gone.push(row);

        let room = this.voiceRooms.get(row.channel_id);
        if (!room) {
          room = new Map();
          this.voiceRooms.set(row.channel_id, room);
        }

        const participant: VoiceParticipant = {
          userId: row.user_id,
          displayName: row.display_name,
          muted: Boolean(row.muted),
          deafened: Boolean(row.deafened),
          speaking: isBot && this.musicStates.get(row.channel_id)?.status === 'playing',
          camera: Boolean(row.camera),
          isBot,
        };
        room.set(row.user_id, participant);
        this.userVoiceChannel.set(row.user_id, row.channel_id);
      }

      // Leaves like everybody else, so the others hear of it and a lonely music bot stops.
      for (const row of gone) this.leaveVoiceRoom(row.user_id, row.channel_id);
    } catch (err) {
      console.warn('Failed to load voice rooms from SQLite:', err);
    }
  }

  private participantsOf(channelId: string): ServerVoiceParticipantsPayload {
    const participants = [...(this.voiceRooms.get(channelId)?.values() ?? [])];
    const hasPeople = participants.some((p) => !p.isBot && !p.userId.startsWith('bot-'));
    return { channelId, participants, startedAt: this.voiceCalls.update(channelId, hasPeople) };
  }

  private sendAllVoiceParticipants(ws: WebSocket): void {
    this.ensureVoiceRoomsLoaded();
    const voiceChanRows = [...this.sql.exec(`SELECT id FROM channels WHERE type = 'voice'`)] as {
      id: string;
    }[];
    for (const chan of voiceChanRows) {
      this.send(ws, WsServerEvents.VOICE_PARTICIPANTS, this.participantsOf(chan.id));
    }
  }

  private handleMessageSend(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    const parse = ClientMsgSendPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Mesaj içeriği geçersiz', envelope.id);
      return;
    }

    const { channelId, attachments, poll } = parse.data;
    // An encrypted poll carries its real text in the content, and only placeholders in the poll.
    const isPlainPoll = poll && !isSealed(parse.data.content);
    const content = isPlainPoll ? pollText(poll) : parse.data.content;
    const { id: clientId } = envelope;
    const chanRows = this.sql.exec(`SELECT id FROM channels WHERE id = ?`, channelId);
    if (!firstRow(chanRows)) {
      this.sendError(ws, 'CHANNEL_NOT_FOUND', 'Kanal bulunamadı', clientId);
      return;
    }

    const threadId = parse.data.threadId || null;
    if (threadId && !this.messages.find(threadId, channelId)) {
      this.sendError(ws, 'MESSAGE_NOT_FOUND', 'Yanıtlanan mesaj silinmiş', clientId);
      return;
    }

    const now = Date.now();
    const sent = clientId ? this.messages.findSent(session.userId, channelId, clientId, now) : null;
    if (sent) {
      // Our answer to the first attempt was lost; only the sender still waits for it.
      this.send(ws, WsServerEvents.MSG_NEW, sent, clientId);
      return;
    }

    const refusal = this.whyNotSend(session.userId, attachments.length > 0, Boolean(poll));
    if (refusal) {
      this.sendError(ws, 'FORBIDDEN', refusal, clientId);
      return;
    }
    if (!this.roles.can(session.userId, 'manageMessages')) {
      const wait = this.settings.slowModeWait(session.userId, now);
      if (wait > 0) {
        this.sendRateLimited(ws, wait, clientId);
        return;
      }
    }
    this.settings.noteSent(session.userId, now);

    const message = this.messages.add({
      id: ulid(),
      clientId,
      channelId,
      authorId: session.userId,
      authorName: session.displayName,
      content,
      attachments,
      replyTo: parse.data.replyTo || null,
      threadId,
      createdAt: now,
      poll,
    });
    this.broadcast(WsServerEvents.MSG_NEW, message, clientId);

    if (threadId) {
      // The badge on the first message updates live
      this.broadcast(WsServerEvents.MSG_UPDATED, {
        channelId,
        messageId: threadId,
        threadCount: this.messages.countReply(threadId, 1, now),
        threadLastReplyAt: now,
      });
    }
  }

  private whyNotSend(userId: string, hasFiles: boolean, isPoll: boolean): string | null {
    if (this.settings.isSilenced(userId, Date.now())) return 'Bu grupta susturuldun';
    if (!this.roles.can(userId, 'sendMessages')) return 'Bu grupta yazma yetkin yok';
    if (hasFiles && !this.roles.can(userId, 'sendFiles')) return 'Görsel gönderme yetkin yok';
    if (isPoll && !this.roles.can(userId, 'createPolls')) return 'Anket açma yetkin yok';
    return null;
  }

  private handleMessageEdit(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    const parse = ClientMsgEditPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Mesaj düzenleme parametreleri geçersiz');
      return;
    }

    const { channelId, messageId, content } = parse.data;

    const msg = this.messages.find(messageId, channelId);
    if (!msg) {
      this.sendError(ws, 'MESSAGE_NOT_FOUND', 'Düzenlenecek mesaj bulunamadı', envelope.id);
      return;
    }
    if (msg.author_id !== session.userId) {
      this.sendError(ws, 'FORBIDDEN', 'Yalnızca kendi mesajınızı düzenleyebilirsiniz', envelope.id);
      return;
    }
    if (!this.mayWrite(session.userId)) {
      this.sendError(ws, 'FORBIDDEN', 'Bu grupta yazma yetkin yok', envelope.id);
      return;
    }
    if (this.messages.polls.of([messageId])[messageId]) {
      this.sendError(ws, 'FORBIDDEN', 'Anketler düzenlenemez', envelope.id);
      return;
    }

    const now = Date.now();
    this.messages.edit(messageId, content, now);

    this.broadcast(WsServerEvents.MSG_UPDATED, {
      channelId,
      messageId,
      authorId: session.userId,
      content,
      editedAt: now,
    });
  }

  private handleMessageDelete(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    const parse = ClientMsgDeletePayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Mesaj silme parametreleri geçersiz');
      return;
    }

    const { channelId, messageId } = parse.data;

    const msg = this.messages.find(messageId, channelId);
    if (!msg) {
      this.sendError(ws, 'MESSAGE_NOT_FOUND', 'Silinecek mesaj bulunamadı', envelope.id);
      return;
    }
    if (msg.author_id !== session.userId && !this.roles.can(session.userId, 'manageMessages')) {
      this.sendError(ws, 'FORBIDDEN', 'Bu mesajı silme yetkiniz yok', envelope.id);
      return;
    }

    this.ctx.storage.transactionSync(() => this.messages.erase(msg));
    this.broadcast(WsServerEvents.MSG_DELETED, { channelId, messageId });

    if (msg.thread_id) {
      const threadId = String(msg.thread_id);
      this.broadcast(WsServerEvents.MSG_UPDATED, {
        channelId,
        messageId: threadId,
        threadCount: this.messages.countReply(threadId, -1),
      });
    }
  }

  private handleRoles(ws: WebSocket, userId: string, { t, d }: WsEnvelope): void {
    const refusal = this.ctx.storage.transactionSync(() => this.changeRoles(userId, t, d));
    if (refusal) this.sendError(ws, 'FORBIDDEN', refusal);
    else this.broadcast(WsServerEvents.ROLES_UPDATED, this.roles.state());
  }

  private changeRoles(userId: string, type: string, data: unknown): string | null {
    if (type === WsClientEvents.ROLE_SAVE) {
      const role = ClientRoleSavePayloadSchema.safeParse(data);
      if (role.success) return this.roles.save(userId, role.data, ulid(), Date.now());
    } else if (type === WsClientEvents.ROLE_DELETE) {
      const role = ClientRoleDeletePayloadSchema.safeParse(data);
      if (role.success) return this.roles.remove(userId, role.data.roleId);
    } else if (type === WsClientEvents.ROLE_EVERYONE) {
      const everyone = ClientEveryonePayloadSchema.safeParse(data);
      if (everyone.success) {
        return this.roles.setEveryone(userId, everyone.data.permissions, Date.now());
      }
    } else {
      const change = ClientMemberRolePayloadSchema.safeParse(data);
      if (change.success) return this.roles.assign(userId, change.data);
    }
    return 'Rol bilgileri geçersiz';
  }

  private handleGroupSettings(ws: WebSocket, userId: string, data: unknown): void {
    const parsed = ClientGroupSettingsPayloadSchema.safeParse(data);
    if (!parsed.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Grup ayarları geçersiz');
      return;
    }
    const needed = neededFor(parsed.data);
    if (needed.length === 0) return;
    for (const permission of needed) {
      if (!this.isAllowed(ws, userId, permission, 'Bu ayarı değiştirme yetkin yok')) return;
    }
    const before = this.groupName();
    this.settings.change(parsed.data);
    const name = this.groupName();
    this.broadcastGroupUpdate();
    if (name !== before) this.ctx.waitUntil(this.tellMembersName(name));
  }

  private groupName(): string {
    return String(firstRow(this.sql.exec(`SELECT name FROM group_meta LIMIT 1`))?.name ?? '');
  }

  /** People's own group lists keep the name too, for devices that see the group first there. */
  private async tellMembersName(groupName: string): Promise<void> {
    const body = JSON.stringify({ groupId: this.groupId(), groupName });
    const members = [...this.sql.exec(`SELECT user_id FROM members WHERE banned = 0`)];
    await Promise.allSettled(
      members.map(({ user_id }) =>
        this.env.USER_DO.get(this.env.USER_DO.idFromName(String(user_id))).fetch(
          'http://do/internal/rename-membership',
          { method: 'POST', body },
        ),
      ),
    );
  }

  private handleChannelOrder(ws: WebSocket, userId: string, data: unknown): void {
    const parsed = ChannelOrderPayloadSchema.safeParse(data);
    if (!parsed.success) return;
    if (!this.isAllowed(ws, userId, 'manageChannels', 'Kanal düzenleme yetkiniz yok')) return;
    this.ctx.storage.transactionSync(() => this.settings.orderChannels(parsed.data.channelIds));
    this.broadcast(WsServerEvents.CHANNEL_ORDER, parsed.data);
  }

  private handleMemberSilence(ws: WebSocket, userId: string, data: unknown): void {
    const parsed = ClientMemberSilencePayloadSchema.safeParse(data);
    if (!parsed.success) return;
    const { userId: targetId, minutes } = parsed.data;
    if (!this.roles.canActOn(userId, targetId, 'silenceMembers')) {
      this.sendError(ws, 'FORBIDDEN', 'Bu kişiyi susturma yetkin yok');
      return;
    }
    const now = Date.now();
    this.settings.silence(targetId, minutes, now);
    this.broadcast(WsServerEvents.SILENCES, { silences: this.settings.silences(now) });
  }

  private handleMemberDisconnect(ws: WebSocket, userId: string, data: unknown): void {
    const parsed = MemberTargetPayloadSchema.safeParse(data);
    if (!parsed.success) return;
    const targetId = parsed.data.userId;
    if (!this.roles.canActOn(userId, targetId, 'disconnectMembers')) {
      this.sendError(ws, 'FORBIDDEN', 'Bu kişiyi sesten çıkarma yetkin yok');
      return;
    }
    this.ensureVoiceRoomsLoaded();
    const channelId = this.userVoiceChannel.get(targetId);
    if (!channelId) return;
    this.sendToUser(targetId, WsServerEvents.VOICE_REMOVED, { channelId });
    this.leaveVoiceRoom(targetId, channelId);
  }

  private handleBans(ws: WebSocket, userId: string, { t, d }: WsEnvelope): void {
    if (!this.isAllowed(ws, userId, 'banMembers', 'Yasakları görme yetkin yok')) return;
    if (t === WsClientEvents.BAN_REMOVE) {
      const parsed = MemberTargetPayloadSchema.safeParse(d);
      if (parsed.success) this.settings.unban(parsed.data.userId);
    }
    this.send(ws, WsServerEvents.BANS, { bans: this.settings.bans() });
  }

  private handlePollVote(ws: WebSocket, session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientPollVotePayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Oy geçersiz');
      return;
    }
    const { channelId, messageId, answers } = parse.data;
    const isCounted =
      this.messages.find(messageId, channelId) !== null &&
      this.messages.polls.vote(messageId, session.userId, answers, Date.now());
    if (isCounted) this.broadcastPoll(channelId, messageId);
    else this.sendError(ws, 'POLL_CLOSED', 'Bu ankete oy verilemiyor');
  }

  private handlePollEnd(ws: WebSocket, session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientPollEndPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Anket bulunamadı');
      return;
    }
    const { channelId, messageId } = parse.data;
    const poll = this.messages.find(messageId, channelId);
    const isAllowed =
      poll?.author_id === session.userId || this.roles.can(session.userId, 'manageMessages');
    if (!poll || !isAllowed) {
      this.sendError(ws, 'FORBIDDEN', 'Bu anketi bitirme yetkiniz yok');
      return;
    }
    this.messages.polls.end(messageId, Date.now());
    this.broadcastPoll(channelId, messageId);
  }

  private broadcastPoll(channelId: string, messageId: string): void {
    const poll = this.messages.polls.of([messageId])[messageId];
    if (poll) this.broadcast(WsServerEvents.POLL_UPDATED, { channelId, messageId, poll });
  }

  private handleReactAdd(ws: WebSocket, session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientReactAddPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Tepki parametreleri geçersiz');
      return;
    }
    if (!this.isAllowed(ws, session.userId, 'addReactions', 'Tepki verme yetkin yok')) return;

    const { channelId, messageId, emoji } = parse.data;

    const msgRows = [
      ...this.sql.exec(
        `SELECT id FROM messages WHERE id = ? AND channel_id = ? AND deleted = 0`,
        messageId,
        channelId,
      ),
    ];
    if (msgRows.length === 0) {
      this.sendError(ws, 'MESSAGE_NOT_FOUND', 'Tepki verilecek mesaj bulunamadı');
      return;
    }

    this.sql.exec(
      `INSERT OR IGNORE INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)`,
      messageId,
      session.userId,
      emoji,
    );

    const reactions = this.messages.reactions(messageId);

    this.broadcast(WsServerEvents.REACT_UPDATED, {
      channelId,
      messageId,
      emoji,
      reactions,
    });
  }

  private handleReactRemove(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    const parse = ClientReactRemovePayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Tepki kaldırma parametreleri geçersiz');
      return;
    }

    const { channelId, messageId, emoji } = parse.data;

    this.sql.exec(
      `DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
      messageId,
      session.userId,
      emoji,
    );

    const reactions = this.messages.reactions(messageId);

    this.broadcast(WsServerEvents.REACT_UPDATED, {
      channelId,
      messageId,
      emoji,
      reactions,
    });
  }

  private handleHistoryFetch(ws: WebSocket, envelope: WsEnvelope): void {
    const parse = ClientHistoryFetchPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Geçmiş sorgu parametreleri hatalı');
      return;
    }

    const { channelId, before, limit } = parse.data;
    const page = this.messages.history(channelId, before, limit);
    this.send(ws, WsServerEvents.HISTORY_DATA, { channelId, ...page }, envelope.id);
  }

  private handleThreadFetch(ws: WebSocket, envelope: WsEnvelope): void {
    const parse = ClientThreadFetchPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Alt mesaj sorgu parametreleri hatalı');
      return;
    }

    const { channelId, threadId, before, limit } = parse.data;
    const page = this.messages.thread(channelId, threadId, before, limit);
    this.send(ws, WsServerEvents.THREAD_DATA, { channelId, threadId, ...page }, envelope.id);
  }

  private handleTyping(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientTypingPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    if (!this.mayWrite(session.userId)) return;
    const now = Date.now();
    const last = this.typingMap.get(session.userId) ?? 0;
    if (now - last < 3000) return; // 3 sec throttle

    this.typingMap.set(session.userId, now);

    this.broadcast(
      WsServerEvents.TYPING_USER,
      {
        channelId: parse.data.channelId,
        userId: session.userId,
        displayName: session.displayName,
      },
      undefined,
      session.userId, // do not echo back to sender
    );
  }

  private handleChannelCreate(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    if (!this.roles.can(session.userId, 'manageChannels')) {
      this.sendError(ws, 'FORBIDDEN', 'Kanal oluşturma yetkiniz yok');
      return;
    }

    const parse = ClientChannelCreatePayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Kanal bilgileri geçersiz');
      return;
    }

    const id = ulid();
    const now = Date.now();
    this.sql.exec(
      `INSERT INTO channels (id, name, type, position, created_at) VALUES (?, ?, ?, 99, ?)`,
      id,
      parse.data.name,
      parse.data.type,
      now,
    );

    const groupId = this.groupId();
    const channel: Channel = {
      id,
      groupId,
      name: parse.data.name,
      type: parse.data.type,
      position: 99,
      createdAt: now,
    };

    this.broadcast(WsServerEvents.CHANNEL_CREATED, channel, envelope.id);
  }

  private handleChannelRename(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    if (!this.roles.can(session.userId, 'manageChannels')) {
      this.sendError(ws, 'FORBIDDEN', 'Kanal düzenleme yetkiniz yok');
      return;
    }

    const parse = ClientChannelRenamePayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    this.sql.exec(
      `UPDATE channels SET name = ? WHERE id = ?`,
      parse.data.name,
      parse.data.channelId,
    );
    this.broadcast(
      WsServerEvents.CHANNEL_UPDATED,
      { channelId: parse.data.channelId, name: parse.data.name },
      envelope.id,
    );
  }

  private handleChannelDelete(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    if (!this.roles.can(session.userId, 'manageChannels')) {
      this.sendError(ws, 'FORBIDDEN', 'Kanal silme yetkiniz yok');
      return;
    }

    const parse = ClientChannelDeletePayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    // Nobody can stay in a channel that is gone.
    this.ensureVoiceRoomsLoaded();
    for (const userId of [...(this.voiceRooms.get(parse.data.channelId)?.keys() ?? [])]) {
      this.leaveVoiceRoom(userId, parse.data.channelId);
    }
    this.voiceCalls.forget(parse.data.channelId);
    this.sql.exec(`DELETE FROM channels WHERE id = ?`, parse.data.channelId);
    this.broadcast(
      WsServerEvents.CHANNEL_DELETED,
      { channelId: parse.data.channelId },
      envelope.id,
    );
  }

  private handleVoiceJoin(ws: WebSocket, session: WsSessionAttachment, envelope: WsEnvelope): void {
    this.ensureVoiceRoomsLoaded();
    const parse = ClientVoiceJoinPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Ses kanalına katılım parametreleri geçersiz');
      return;
    }

    if (!this.roles.can(session.userId, 'joinVoice')) {
      this.sendError(ws, 'VOICE_FORBIDDEN', 'Bu grupta sese katılma yetkin yok');
      return;
    }

    const { channelId, customSound, isConnecting } = parse.data;
    const chanRows = [
      ...this.sql.exec(`SELECT id, type FROM channels WHERE id = ?`, channelId),
    ] as { id: string; type: string }[];
    if (chanRows.length === 0 || chanRows[0]?.type !== 'voice') {
      this.sendError(ws, 'CHANNEL_NOT_FOUND', 'Ses kanalı bulunamadı');
      return;
    }

    // Checked before leaving the current channel, so a full one does not cost both.
    const waiting = this.voiceRooms.get(channelId);
    if (waiting && waiting.size >= 10 && !waiting.has(session.userId)) {
      this.sendError(ws, 'VOICE_CHANNEL_FULL', 'Ses kanalı dolu (maksimum 10 kullanıcı)');
      return;
    }

    const currentChannelId = this.userVoiceChannel.get(session.userId);
    if (currentChannelId && currentChannelId !== channelId) {
      this.leaveVoiceRoom(session.userId, currentChannelId);
    }

    let room = this.voiceRooms.get(channelId);
    if (!room) {
      room = new Map();
      this.voiceRooms.set(channelId, room);
    }

    const isBot = session.userId.startsWith('bot-');
    const participant: VoiceParticipant = {
      userId: session.userId,
      displayName: session.displayName,
      muted: false,
      deafened: false,
      speaking: false,
      camera: false,
      isBot,
      isConnecting,
    };

    // Get list of existing participants BEFORE adding this new one (for mesh offer initiation)
    const existingParticipants = Array.from(room.values());

    room.set(session.userId, participant);
    this.userVoiceChannel.set(session.userId, channelId);
    this.setVoiceHolder(session.userId, ws, channelId);

    // Persist to SQLite
    this.sql.exec(
      `INSERT OR REPLACE INTO voice_participants (channel_id, user_id, display_name, muted, deafened, speaking, camera, is_bot, joined_at)
       VALUES (?, ?, ?, 0, 0, 0, 0, ?, ?)`,
      channelId,
      session.userId,
      session.displayName,
      isBot ? 1 : 0,
      Date.now(),
    );

    // Broadcast to all connected clients in the group so channel avatars & mesh update
    this.broadcast(
      WsServerEvents.VOICE_USER_JOINED,
      {
        channelId,
        userId: session.userId,
        displayName: session.displayName,
        currentParticipants: existingParticipants,
        customSound,
        isConnecting,
      },
      envelope.id,
    );

    // Broadcast full participants snapshot for authoritative sync across all clients
    this.broadcast(WsServerEvents.VOICE_PARTICIPANTS, this.participantsOf(channelId));

    // Send currently active screen shares in this channel to the newly joined user
    const channelShares = this.sharesIn(channelId);
    if (channelShares.length > 0) {
      this.send(ws, WsServerEvents.SHARE_ACTIVE_LIST, {
        channelId,
        shares: channelShares,
      });
    }

    const musicState = this.musicStates.get(channelId);
    if (musicState && musicState.status !== 'stopped') {
      this.send(ws, WsServerEvents.MUSIC_STATE, musicState);
    }
  }

  private handleVoiceLeave(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientVoiceLeavePayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, customSound } = parse.data;
    this.leaveVoiceRoom(session.userId, channelId, envelope.id, customSound);
  }

  private leaveVoiceRoom(
    userId: string,
    channelId: string,
    envelopeId?: string,
    customSound?: boolean,
  ): void {
    this.ensureVoiceRoomsLoaded();
    const room = this.voiceRooms.get(channelId);
    if (room && room.has(userId)) {
      room.delete(userId);
      this.sql.exec(
        `DELETE FROM voice_participants WHERE channel_id = ? AND user_id = ?`,
        channelId,
        userId,
      );

      const humansLeft = Array.from(room.values()).filter(
        (p) => !p.isBot && !p.userId.startsWith('bot-'),
      );
      const botId = 'bot-music';
      if (humansLeft.length === 0) {
        if (room.has(botId)) {
          room.delete(botId);
          this.sql.exec(
            `DELETE FROM voice_participants WHERE channel_id = ? AND user_id = ?`,
            channelId,
            botId,
          );
          this.broadcast(WsServerEvents.VOICE_USER_LEFT, { channelId, userId: botId });
        }
        const mState = this.musicStates.get(channelId);
        if (mState) {
          mState.status = 'stopped';
          mState.currentTrack = null;
          mState.queue = [];
          mState.positionSeconds = 0;
          mState.hostUserId = '';
          mState.hostDisplayName = '';
          saveMusicState(this.sql, mState);
          this.broadcast(WsServerEvents.MUSIC_STATE, mState);
        }
      } else if (humansLeft.length > 0 && humansLeft[0]) {
        const mState = this.musicStates.get(channelId);
        if (mState && mState.hostUserId === userId) {
          mState.hostUserId = humansLeft[0].userId;
          mState.hostDisplayName = humansLeft[0].displayName;
          saveMusicState(this.sql, mState);
          this.broadcast(WsServerEvents.MUSIC_STATE, mState);
        }
      }

      if (room.size === 0) {
        this.voiceRooms.delete(channelId);
      }
    }
    if (this.userVoiceChannel.get(userId) === channelId) {
      this.userVoiceChannel.delete(userId);
    }
    if (this.isSharing(userId, channelId)) {
      this.broadcast(WsServerEvents.SHARE_STOPPED, { channelId, userId });
    }
    this.setVoiceHolder(userId, null, channelId);

    this.broadcast(
      WsServerEvents.VOICE_USER_LEFT,
      {
        channelId,
        userId,
        customSound,
      },
      envelopeId,
    );

    // Broadcast authoritative participants update so all clients have consistent list
    this.broadcast(WsServerEvents.VOICE_PARTICIPANTS, this.participantsOf(channelId));
  }

  private isInVoice(userId: string, channelId: string): boolean {
    this.ensureVoiceRoomsLoaded();
    return this.voiceRooms.get(channelId)?.has(userId) ?? false;
  }

  private handleVoiceSignal(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientVoiceSignalPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const route = routeVoiceSignal(
      session.userId,
      parse.data,
      this.musicStates.get(parse.data.channelId)?.hostUserId,
    );
    // A call is only between people who are in the channel and can see each other there.
    if (!route || !this.isInVoice(session.userId, parse.data.channelId)) return;
    if (!this.isInVoice(route.toUserId, parse.data.channelId)) return;
    this.sendToUser(route.toUserId, WsServerEvents.VOICE_SIGNAL, route.signal);
  }

  private handleVoiceState(session: WsSessionAttachment, envelope: WsEnvelope): void {
    this.ensureVoiceRoomsLoaded();
    const parse = ClientVoiceStatePayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, muted, deafened, speaking, playingSound, playingEffect, isConnecting } =
      parse.data;
    const camera = parse.data.camera && this.roles.can(session.userId, 'useCamera');
    const room = this.voiceRooms.get(channelId);
    const participant = room?.get(session.userId);
    if (!participant) return;

    const isStored =
      participant.muted === muted &&
      participant.deafened === deafened &&
      (camera === undefined || participant.camera === camera);
    participant.muted = muted;
    participant.deafened = deafened;
    participant.speaking = speaking;
    participant.playingSound = playingSound;
    participant.playingEffect = playingEffect;
    participant.isConnecting = isConnecting;
    if (camera !== undefined) participant.camera = camera;

    // Speaking changes all the time and means nothing after a restart, so it is not written.
    if (!isStored) {
      this.sql.exec(
        `UPDATE voice_participants SET muted = ?, deafened = ?, camera = ? WHERE channel_id = ? AND user_id = ?`,
        muted ? 1 : 0,
        deafened ? 1 : 0,
        participant.camera ? 1 : 0,
        channelId,
        session.userId,
      );
    }

    this.broadcast(WsServerEvents.VOICE_STATE, {
      channelId,
      userId: session.userId,
      muted,
      deafened,
      speaking,
      camera: participant.camera,
      playingSound,
      playingEffect,
      isConnecting,
    });
  }

  private handleFileSignal(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientFileSignalPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { targetUserId } = parse.data;
    // The bytes go from one computer to the other, but only after the server passed these on.
    const signal = this.roles.can(session.userId, 'sendFiles')
      ? parse.data.signal
      : withoutSending(parse.data.signal);
    if (!signal) return;

    this.sendToUser(targetUserId, WsServerEvents.FILE_SIGNAL, {
      fromUserId: session.userId,
      signal,
    });
  }

  private handleMemberRename(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    if (!this.renameLimiter.allows(session.userId, Date.now())) return;
    const parsed = ClientMemberRenamePayloadSchema.safeParse(envelope.d);
    if (!parsed.success || parsed.data.displayName === session.displayName) return;

    const { displayName } = parsed.data;
    const { userId } = session;
    this.sql.exec(`UPDATE members SET display_name = ? WHERE user_id = ?`, displayName, userId);
    session.displayName = displayName;
    ws.serializeAttachment(session);
    for (const other of this.ctx.getWebSockets()) {
      const attachment = other.deserializeAttachment() as WsSessionAttachment | null;
      if (attachment?.userId === userId && attachment.displayName !== displayName) {
        other.serializeAttachment({ ...attachment, displayName });
      }
    }

    this.ensureVoiceRoomsLoaded();
    const channelId = this.userVoiceChannel.get(userId);
    const participant = channelId && this.voiceRooms.get(channelId)?.get(userId);
    if (participant) {
      participant.displayName = displayName;
      this.sql.exec(
        `UPDATE voice_participants SET display_name = ? WHERE user_id = ?`,
        displayName,
        userId,
      );
    }
    this.broadcast(WsServerEvents.MEMBER_UPDATED, { userId, displayName });
  }

  private handleMemberStyle(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const now = Date.now();
    if (!this.styleLimiter.allows(session.userId, now)) return;
    const parsed = NameStyleSchema.safeParse(envelope.d);
    // A date in the future would lock out every later choice.
    if (!parsed.success || parsed.data.updatedAt > now + 60_000) return;
    const { userId, displayName } = session;
    const row = firstRow(this.sql.exec(`SELECT name_style FROM members WHERE user_id = ?`, userId));
    const stored = parseNameStyle(row?.name_style);
    if (stored && stored.updatedAt >= parsed.data.updatedAt) return;
    this.sql.exec(
      `UPDATE members SET name_style = ? WHERE user_id = ?`,
      JSON.stringify(parsed.data),
      userId,
    );
    this.broadcast(WsServerEvents.MEMBER_UPDATED, { userId, displayName, nameStyle: parsed.data });
  }

  private broadcastGroupUpdate(): void {
    this.broadcast(WsServerEvents.GROUP_UPDATED, {
      name: this.groupName(),
      settings: this.settings.read(),
      photoSig: this.settings.photoSig(),
    });
  }

  private handleGroupPhoto(session: WsSessionAttachment, envelope: WsEnvelope): void {
    if (!this.photoLimiter.allows(session.userId, Date.now())) return;
    const [meta] = [...this.sql.exec(`SELECT id FROM group_meta LIMIT 1`)] as { id: string }[];
    const route = meta
      ? routeGroupPhoto(
          envelope.d,
          meta.id,
          session.userId,
          this.roles.can(session.userId, 'changePhoto'),
        )
      : null;
    if (route?.kind === 'broadcast') {
      // Members believe the picture because of this, so it has to arrive first.
      this.settings.allowPhoto(route.photo.sig);
      this.broadcastGroupUpdate();
      this.broadcast(WsServerEvents.GROUP_PHOTO, route.photo, undefined, session.userId);
    } else if (route) {
      this.sendToUser(route.toUserId, WsServerEvents.GROUP_PHOTO, route.photo);
    }
  }

  private handleGroupPhotoRequest(session: WsSessionAttachment, envelope: WsEnvelope): void {
    if (!this.photoLimiter.allows(session.userId, Date.now())) return;
    const route = routeGroupPhotoRequest(envelope.d, session.userId);
    if (!route) return;
    this.sendToUser(route.toUserId, WsServerEvents.GROUP_PHOTO_REQUEST, route.request);
  }

  private handleShareStart(
    ws: WebSocket,
    session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    const parse = ClientShareStartPayloadSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Ekran paylaşımı parametreleri geçersiz');
      return;
    }

    const { channelId, quality, mode, hasAudio } = parse.data;
    if (!this.isAllowed(ws, session.userId, 'shareScreen', 'Yayın açma yetkin yok')) return;

    if (!this.isInVoice(session.userId, channelId)) {
      this.sendError(ws, 'FORBIDDEN', 'Ekran paylaşmak için önce ses kanalına katılmalısınız');
      return;
    }

    const attachment = {
      ...session,
      voiceChannelId: channelId,
      share: { quality, mode, hasAudio },
    };
    ws.serializeAttachment(attachment);
    this.broadcast(WsServerEvents.SHARE_STARTED, toShareState(attachment, channelId), envelope.id);
  }

  /** Kept with the connections, so running shares are still known after the server slept. */
  private sharesIn(channelId: string): ScreenShareState[] {
    return this.otherSessions().flatMap(({ session }) =>
      session.share && session.voiceChannelId === channelId
        ? [toShareState(session, channelId)]
        : [],
    );
  }

  private isSharing(userId: string, channelId: string): boolean {
    return this.sharesIn(channelId).some((share) => share.userId === userId);
  }

  private handleShareStop(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientShareStopPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId } = parse.data;
    for (const { socket, session: other } of this.otherSessions()) {
      if (other.userId === session.userId && other.voiceChannelId === channelId && other.share) {
        socket.serializeAttachment({ ...other, share: undefined });
      }
    }
    this.broadcast(
      WsServerEvents.SHARE_STOPPED,
      { channelId, userId: session.userId },
      envelope.id,
    );
  }

  private handleShareSignal(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientShareSignalPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, targetUserId, signal } = parse.data;
    // Only people in the voice channel may watch, and one of the two must really be sharing.
    if (!this.isInVoice(session.userId, channelId) || !this.isInVoice(targetUserId, channelId)) {
      return;
    }
    if (!this.isSharing(session.userId, channelId) && !this.isSharing(targetUserId, channelId)) {
      return;
    }

    this.sendToUser(targetUserId, WsServerEvents.SHARE_SIGNAL, {
      channelId,
      fromUserId: session.userId,
      signal,
    });
  }

  private handleShareAnnotationDraw(_session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientAnnotationDrawPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    if (!this.isSharing(parse.data.streamUserId, parse.data.channelId)) return;
    this.broadcast(WsServerEvents.SHARE_ANNOTATION_DRAW, parse.data, envelope.id);
  }

  private handleShareAnnotationClear(_session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientAnnotationClearPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    if (!this.isSharing(parse.data.streamUserId, parse.data.channelId)) return;
    this.broadcast(WsServerEvents.SHARE_ANNOTATION_CLEAR, parse.data, envelope.id);
  }

  private handleRemoteControlRequest(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientRemoteControlRequestPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, streamUserId } = parse.data;
    if (!this.isSharing(streamUserId, channelId)) return;
    this.sendToUser(streamUserId, WsServerEvents.SHARE_RC_REQUEST, {
      channelId,
      requesterUserId: session.userId,
      requesterDisplayName: session.displayName,
    });
  }

  private handleRemoteControlResponse(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientRemoteControlResponsePayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, requesterUserId, approved } = parse.data;
    if (!this.isSharing(session.userId, channelId)) return;
    this.sendToUser(requesterUserId, WsServerEvents.SHARE_RC_RESPONSE, {
      channelId,
      streamUserId: session.userId,
      approved,
    });
  }

  private handleRemoteControlEvent(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientRemoteControlEventPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, streamUserId, event } = parse.data;
    if (!this.isSharing(streamUserId, channelId)) return;
    this.sendToUser(streamUserId, WsServerEvents.SHARE_RC_EVENT, {
      channelId,
      fromUserId: session.userId,
      fromDisplayName: session.displayName,
      event,
    });
  }

  private handleRemoteControlStop(session: WsSessionAttachment, envelope: WsEnvelope): void {
    const parse = ClientRemoteControlStopPayloadSchema.safeParse(envelope.d);
    if (!parse.success) return;

    const { channelId, targetUserId } = parse.data;
    this.sendToUser(targetUserId, WsServerEvents.SHARE_RC_STOP, {
      channelId,
      stoppedByUserId: session.userId,
    });
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const session = ws.deserializeAttachment() as WsSessionAttachment | null;
    if (this.exists && session?.authenticated && session.userId) {
      // Check if user has other open sockets
      const remainingSockets = this.ctx.getWebSockets().filter((s) => {
        const att = s.deserializeAttachment() as WsSessionAttachment | null;
        return att?.userId === session.userId && s !== ws;
      });

      // Another device may have chosen a different state.
      if (remainingSockets.length === 0 || session.presence) {
        this.broadcastPresence(session.userId, ws);
      }

      // The rooms may not be in memory: closing a connection can be what woke the server.
      const { userId, voiceChannelId } = session;
      const others = this.otherSessions(ws).map((o) => o.session);
      if (voiceChannelId && !isPlaceHeld(others, userId, voiceChannelId)) {
        this.leaveVoiceRoom(userId, voiceChannelId);
      }
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private sendToUser(userId: string, type: string, data: unknown, id?: string): void {
    const payload = JSON.stringify({ v: 1, t: type, id, d: data });
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsSessionAttachment | null;
      if (att?.userId === userId) {
        try {
          ws.send(att.isOutdated ? readableByOldApps(payload) : payload);
        } catch {
          // ignore write failure
        }
      }
    }
  }

  private handleMusicAction(
    ws: WebSocket,
    _session: WsSessionAttachment,
    envelope: WsEnvelope,
  ): void {
    const parse = MusicActionSchema.safeParse(envelope.d);
    if (!parse.success) {
      this.sendError(ws, 'INVALID_PAYLOAD', 'Müzik eylemi parametreleri geçersiz');
      return;
    }

    const action = parse.data;
    const { channelId } = action;
    // The computer that plays the music reports the end of each song this way.
    const isPlayer =
      action.action === 'skip' && this.musicStates.get(channelId)?.hostUserId === _session.userId;
    if (!isPlayer && !this.isAllowed(ws, _session.userId, 'playMusic', 'Müzik çalma yetkin yok')) {
      return;
    }
    if (!this.isInVoice(_session.userId, channelId)) {
      this.sendError(ws, 'FORBIDDEN', 'Müziği yönetmek için ses kanalında olmalısın');
      return;
    }

    let state = this.musicStates.get(channelId);
    if (!state) {
      state = {
        channelId,
        currentTrack: null,
        status: 'stopped',
        positionSeconds: 0,
        lastUpdatedTimestamp: Date.now(),
        queue: [],
        loopMode: 'off',
      };
      this.musicStates.set(channelId, state);
    }

    const now = Date.now();

    switch (action.action) {
      case 'play': {
        state.hostUserId = _session.userId;
        state.hostDisplayName = _session.displayName;
        if (action.track) {
          state.currentTrack = action.track;
          state.status = 'playing';
          state.positionSeconds = 0;
          state.lastUpdatedTimestamp = now;
        } else if (state.currentTrack) {
          state.status = 'playing';
          state.lastUpdatedTimestamp = now;
        } else if (state.queue.length > 0) {
          const next = state.queue.shift();
          state.currentTrack = next || null;
          state.status = 'playing';
          state.positionSeconds = 0;
          state.lastUpdatedTimestamp = now;
        }
        break;
      }

      case 'pause': {
        if (state.status === 'playing') {
          const elapsed = (now - state.lastUpdatedTimestamp) / 1000;
          state.positionSeconds = Math.max(0, state.positionSeconds + elapsed);
          state.status = 'paused';
          state.lastUpdatedTimestamp = now;
        }
        break;
      }

      case 'resume': {
        if (state.status === 'paused') {
          state.status = 'playing';
          state.lastUpdatedTimestamp = now;
        }
        break;
      }

      case 'seek': {
        state.positionSeconds = Math.max(0, action.positionSeconds);
        state.lastUpdatedTimestamp = now;
        break;
      }

      case 'skip': {
        if (state.loopMode === 'single' && state.currentTrack) {
          state.positionSeconds = 0;
          state.lastUpdatedTimestamp = now;
        } else {
          if (state.loopMode === 'all' && state.currentTrack) {
            state.queue.push(state.currentTrack);
          }
          const next = state.queue.shift();
          if (next) {
            state.currentTrack = next;
            state.status = 'playing';
            state.positionSeconds = 0;
            state.lastUpdatedTimestamp = now;
            const room = this.voiceRooms.get(channelId);
            const host = pickMusicHost(state.hostUserId, _session.userId, room);
            if (host === _session.userId) state.hostDisplayName = _session.displayName;
            state.hostUserId = host;
          } else {
            state.currentTrack = null;
            state.status = 'stopped';
            state.positionSeconds = 0;
            state.lastUpdatedTimestamp = now;
          }
        }
        break;
      }

      case 'queue_add':
      case 'queue_add_many': {
        const isMany = action.action === 'queue_add_many';
        const tracks = isMany ? action.tracks : [action.track];
        if (!addToQueue(state, tracks, _session, now, isMany && action.playNow)) {
          this.sendError(ws, 'QUEUE_FULL', `Sırada en fazla ${MAX_MUSIC_QUEUE} şarkı olabilir`);
          return;
        }
        break;
      }

      case 'queue_remove': {
        state.queue = state.queue.filter((t) => t.id !== action.trackId);
        break;
      }

      case 'stop': {
        state.currentTrack = null;
        state.status = 'stopped';
        state.positionSeconds = 0;
        state.queue = [];
        state.lastUpdatedTimestamp = now;
        break;
      }

      case 'loop_mode': {
        state.loopMode = action.mode;
        break;
      }
    }

    // Sync Bot participant in the voice room
    const botId = 'bot-music';
    let room = this.voiceRooms.get(channelId);
    if (!room && state.status === 'playing') {
      room = new Map();
      this.voiceRooms.set(channelId, room);
    }

    if (room) {
      if (state.status === 'playing') {
        if (!room.has(botId)) {
          const botParticipant: VoiceParticipant = {
            userId: botId,
            displayName: 'Echo Müzik',
            muted: false,
            deafened: false,
            speaking: true,
            camera: false,
            isBot: true,
            botId: 'bot-music',
            botType: 'music',
          };
          const existingParticipants = Array.from(room.values());
          room.set(botId, botParticipant);
          this.sql.exec(
            `INSERT OR REPLACE INTO voice_participants (channel_id, user_id, display_name, muted, deafened, speaking, camera, is_bot, joined_at)
             VALUES (?, ?, 'Echo Müzik', 0, 0, 1, 0, 1, ?)`,
            channelId,
            botId,
            now,
          );
          this.broadcast(WsServerEvents.VOICE_USER_JOINED, {
            channelId,
            userId: botId,
            displayName: 'Echo Müzik',
            currentParticipants: existingParticipants,
          });
          this.broadcast(WsServerEvents.VOICE_PARTICIPANTS, this.participantsOf(channelId));
        } else {
          const bp = room.get(botId)!;
          bp.speaking = true;
          this.broadcast(WsServerEvents.VOICE_STATE, {
            channelId,
            userId: botId,
            muted: false,
            deafened: false,
            speaking: true,
            camera: false,
          });
        }
      } else if (state.status === 'paused') {
        if (room.has(botId)) {
          const bp = room.get(botId)!;
          bp.speaking = false;
          this.broadcast(WsServerEvents.VOICE_STATE, {
            channelId,
            userId: botId,
            muted: false,
            deafened: false,
            speaking: false,
            camera: false,
          });
        }
      } else if (state.status === 'stopped') {
        if (room.has(botId)) {
          room.delete(botId);
          this.sql.exec(
            `DELETE FROM voice_participants WHERE channel_id = ? AND user_id = ?`,
            channelId,
            botId,
          );
          this.broadcast(WsServerEvents.VOICE_USER_LEFT, {
            channelId,
            userId: botId,
          });
          if (room.size === 0) {
            this.voiceRooms.delete(channelId);
          }
          this.broadcast(WsServerEvents.VOICE_PARTICIPANTS, this.participantsOf(channelId));
        }
      }
    }

    saveMusicState(this.sql, state);
    this.broadcast(WsServerEvents.MUSIC_STATE, state, envelope.id);
  }

  private send(ws: WebSocket, type: string, data: unknown, id?: string): void {
    const payload = JSON.stringify({ v: 1, t: type, id, d: data });
    const session = ws.deserializeAttachment() as WsSessionAttachment | null;
    try {
      ws.send(session?.isOutdated ? readableByOldApps(payload) : payload);
    } catch {
      // socket likely closed
    }
  }

  private broadcast(type: string, data: unknown, id?: string, skipUserId?: string): void {
    const payload = JSON.stringify({ v: 1, t: type, id, d: data });
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsSessionAttachment | null;
      // Anybody can open a connection; only members who proved who they are may listen.
      if (!att?.authenticated) continue;
      if (skipUserId && att.userId === skipUserId) continue;
      try {
        ws.send(att.isOutdated ? readableByOldApps(payload) : payload);
      } catch {
        // ignore write failure
      }
    }
  }

  /** The id of the event that failed, so the client knows which of its messages it was. */
  private sendError(ws: WebSocket, code: string, message: string, id?: string): void {
    this.send(ws, WsServerEvents.ERROR, { code, message }, id);
  }

  private sendRateLimited(ws: WebSocket, retryAfterMs: number, id?: string): void {
    this.send(ws, WsServerEvents.RATE_LIMITED, { retryAfterMs }, id);
  }
}

function toShareState(session: WsSessionAttachment, channelId: string): ScreenShareState {
  return {
    channelId,
    userId: session.userId,
    displayName: session.displayName,
    isSharing: true,
    quality: session.share?.quality ?? '720p30',
    mode: session.share?.mode ?? 'motion',
    hasAudio: session.share?.hasAudio ?? false,
    viewersCount: 0,
  };
}
