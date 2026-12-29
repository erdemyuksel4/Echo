import { DurableObject } from 'cloudflare:workers';
import { isTooOld, WsClientEvents, WsServerEvents } from '@echo/shared';
import type {
  DeviceLinkApproveRequest,
  DeviceLinkClaimRequest,
  DeviceLinkInitRequest,
  DmMessage,
} from '@echo/shared';
import {
  ClientDmSendPayloadSchema as DmSendSchema,
  ClientDmHistoryFetchPayloadSchema as DmHistorySchema,
  ClientDmReadMarkPayloadSchema as DmReadMarkSchema,
  DmDeleteThreadPayloadSchema,
} from '@echo/shared';
import type { Env } from '../index';
import { DeviceLinks, LINK_LIFETIME_MS } from './deviceLinks';
import { DmStore } from './dmStore';
import { parseEnvelope } from './envelope';
import { EventLimiter } from './groupPhoto';
import { isWriting, readableByOldApps, UPDATE_REQUIRED } from './outdatedApps';
import { takeFromQuota } from './quota';
import { firstRow } from './sql';

interface UserSessionAttachment {
  userId: string;
  displayName: string;
  color: string;
  /** This app knows no encryption; see `outdatedApps`. */
  isOutdated?: boolean;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function send(ws: WebSocket, t: string, d: unknown, id?: string): void {
  try {
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    const payload = JSON.stringify({ v: 1, t, id, d });
    ws.send(session?.isOutdated ? readableByOldApps(payload) : payload);
  } catch {
    // socket closed
  }
}

/** What the receiver's object needs to decide whether the sender may write to them. */
interface DmDelivery {
  message: DmMessage;
  senderGroupIds: string[];
}

const MESSAGES_PER_MINUTE = 60;
/** The app asks once an hour, and once more when a call cannot connect. */
const TURN_REQUESTS_PER_HOUR = 30;
const USER_ID = /^[A-Za-z0-9]{10,40}$/;

// ── UserDO ───────────────────────────────────────────────────────────────────

export class UserDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private readonly dms: DmStore;
  private readonly links: DeviceLinks;
  private readonly sendLimiter = new EventLimiter(MESSAGES_PER_MINUTE, 60_000);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = this.ctx.storage.sql;
    this.initDatabase();
    this.dms = new DmStore(this.sql);
    this.links = new DeviceLinks(this.sql);

    // Auto respond to 'ping' with 'pong' for hibernation
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private initDatabase(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS memberships (
        group_id   TEXT PRIMARY KEY,
        group_name TEXT NOT NULL,
        joined_at  INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dm_threads (
        peer_id              TEXT PRIMARY KEY,
        peer_name            TEXT NOT NULL DEFAULT '',
        peer_color           TEXT NOT NULL DEFAULT '#6366f1',
        last_message_at      INTEGER NOT NULL DEFAULT 0,
        last_message_preview TEXT NOT NULL DEFAULT '',
        unread_count         INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS dm_messages (
        id           TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        to_user_id   TEXT NOT NULL,
        from_name    TEXT NOT NULL DEFAULT '',
        from_color   TEXT NOT NULL DEFAULT '#6366f1',
        content      TEXT NOT NULL DEFAULT '',
        created_at   INTEGER NOT NULL,
        deleted      INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_dm_messages_from ON dm_messages(from_user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_dm_messages_to   ON dm_messages(to_user_id, created_at);

      CREATE TABLE IF NOT EXISTS dm_read_state (
        peer_id      TEXT PRIMARY KEY,
        last_read_id TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS device_links (
        session_id        TEXT PRIMARY KEY,
        link_code         TEXT UNIQUE,
        temp_public_key   TEXT NOT NULL,
        target_device     TEXT NOT NULL,
        status            TEXT NOT NULL DEFAULT 'pending',
        claimer_name      TEXT,
        claimer_device    TEXT,
        claimer_pubkey    TEXT,
        encrypted_payload TEXT,
        iv                TEXT,
        created_at        INTEGER NOT NULL,
        expires_at        INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_device_links_code ON device_links(link_code);

      CREATE TABLE IF NOT EXISTS active_users (
        user_id   TEXT PRIMARY KEY,
        last_seen INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS own_key (pubkey TEXT PRIMARY KEY);

      CREATE TABLE IF NOT EXISTS created_groups (
        group_id   TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL
      );
    `);
  }

  /** Whoever wants to write to this person encrypts with it. */
  private keepPublicKey(pubkey: string): void {
    if (pubkey) this.sql.exec(`INSERT OR IGNORE INTO own_key (pubkey) VALUES (?)`, pubkey);
  }

  /** Only device links set it: a finished one must not stay behind. */
  async alarm(): Promise<void> {
    const now = Date.now();
    this.links.removeExpired(now);
    const [next] = [...this.sql.exec(`SELECT MIN(expires_at) AS at FROM device_links`)];
    if (next?.at) await this.ctx.storage.setAlarm(Number(next.at) + 1000);
  }

  private broadcast(t: string, d: unknown, id?: string): void {
    for (const ws of this.ctx.getWebSockets()) send(ws, t, d, id);
  }

  // ── HTTP fetch ─────────────────────────────────────────────────────────────

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // ── Membership ────────────────────────────────────────────────────────────

    if (url.pathname === '/internal/add-membership' && request.method === 'POST') {
      const { groupId, groupName, isOwner } = (await request.json()) as {
        groupId: string;
        groupName: string;
        isOwner?: boolean;
      };
      const now = Date.now();
      this.sql.exec(
        `INSERT OR REPLACE INTO memberships (group_id, group_name, joined_at) VALUES (?, ?, ?)`,
        groupId,
        groupName,
        now,
      );
      if (isOwner) {
        this.sql.exec(
          `INSERT OR IGNORE INTO created_groups (group_id, created_at) VALUES (?, ?)`,
          groupId,
          now,
        );
      }
      return Response.json({ success: true });
    }

    if (url.pathname === '/internal/rename-membership' && request.method === 'POST') {
      const { groupId, groupName } = (await request.json()) as {
        groupId: string;
        groupName: string;
      };
      this.sql.exec(
        `UPDATE memberships SET group_name = ? WHERE group_id = ? COLLATE NOCASE`,
        groupName,
        groupId,
      );
      return Response.json({ success: true });
    }

    if (url.pathname === '/internal/remove-membership' && request.method === 'POST') {
      const { groupId } = (await request.json()) as { groupId: string };
      this.sql.exec(`DELETE FROM memberships WHERE group_id = ?`, groupId);
      this.sql.exec(`DELETE FROM created_groups WHERE group_id = ?`, groupId);
      return Response.json({ success: true });
    }

    if (url.pathname === '/internal/created-groups/count' && request.method === 'GET') {
      const rows = [...this.sql.exec(`SELECT COUNT(*) as cnt FROM created_groups`)];
      const count = Number(rows[0]?.cnt ?? 0);
      return Response.json({ count });
    }

    if (url.pathname === '/internal/memberships' && request.method === 'GET') {
      const rows = [...this.sql.exec(`SELECT * FROM memberships ORDER BY joined_at DESC`)];
      return Response.json(rows);
    }

    // ── Device Linking (QR & Code Transfer) ──────────────────────────────────

    if (url.pathname === '/internal/turn-access' && request.method === 'POST') {
      const allowed =
        this.dms.groupIds().length > 0 &&
        takeFromQuota(this.sql, 'turn', TURN_REQUESTS_PER_HOUR, 60 * 60_000, Date.now());
      return Response.json({ allowed });
    }

    if (url.pathname.startsWith('/internal/device-link/')) {
      const result = await this.handleDeviceLink(request, url);
      if (result) return Response.json(result.body, { status: result.status });
    }

    // ── WebSocket ─────────────────────────────────────────────────────────────

    if (url.pathname === '/internal/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const pair = new WebSocketPair();
      const server = pair[1];
      const userId = url.searchParams.get('userId') ?? '';
      const displayName = url.searchParams.get('displayName') ?? 'Bilinmiyor';
      const color = url.searchParams.get('color') ?? '#6366f1';

      this.ctx.acceptWebSocket(server);
      const minimum = this.env.MIN_APP_VERSION;
      const isOutdated = isTooOld(url.searchParams.get('appVersion') ?? undefined, minimum);
      const attachment: UserSessionAttachment = { userId, displayName, color, isOutdated };
      server.serializeAttachment(attachment);
      this.keepPublicKey(url.searchParams.get('pubkey') ?? '');
      // Every version since 0.1.80 looks for its update when it hears this.
      if (isOutdated) {
        const update = { version: minimum, isRequired: true };
        send(server, WsServerEvents.APP_UPDATE_AVAILABLE, update);
      }

      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    // ── DM: Deliver message from sender DO (called by Worker) ─────────────────

    if (url.pathname === '/internal/dm/deliver' && request.method === 'POST') {
      const { message, senderGroupIds } = (await request.json()) as DmDelivery;
      if (!this.dms.mayReceiveFrom(message.fromUserId, senderGroupIds)) {
        return Response.json({ accepted: false });
      }
      this.dms.saveReceived(message);
      this.broadcast(WsServerEvents.DM_NEW, message);
      return Response.json({ accepted: true });
    }

    // ── Active Users Registry & Update Broadcast ──────────────────────────────

    if (url.pathname === '/internal/active-users/register' && request.method === 'POST') {
      const { userId } = (await request.json()) as { userId?: string };
      if (!userId) {
        return Response.json({ error: 'userId required' }, { status: 400 });
      }
      const now = Date.now();
      this.sql.exec(
        `INSERT OR REPLACE INTO active_users (user_id, last_seen) VALUES (?, ?)`,
        userId,
        now,
      );
      // Prune entries older than 7 days
      this.sql.exec(`DELETE FROM active_users WHERE last_seen < ?`, now - 7 * 24 * 60 * 60 * 1000);
      return Response.json({ ok: true });
    }

    if (url.pathname === '/internal/active-users/list' && request.method === 'GET') {
      // The time is that of connecting, and an app can stay connected for days.
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const rows = [
        ...this.sql.exec(`SELECT user_id FROM active_users WHERE last_seen >= ?`, cutoff),
      ];
      return Response.json({ userIds: rows.map((r) => r.user_id as string) });
    }

    if (url.pathname === '/internal/notify-update' && request.method === 'POST') {
      const payload = (await request.json()) as { version: string; notes?: string };
      const sockets = this.ctx.getWebSockets();
      this.broadcast(WsServerEvents.APP_UPDATE_AVAILABLE, payload);
      return Response.json({ ok: true, delivered: sockets.length });
    }

    if (url.pathname === '/internal/pubkey' && request.method === 'GET') {
      const row = firstRow(this.sql.exec(`SELECT pubkey FROM own_key`));
      return row
        ? Response.json({ pubkey: String(row.pubkey) })
        : Response.json({ error: 'Bilinmiyor' }, { status: 404 });
    }

    // ── DM: Thread list ───────────────────────────────────────────────────────

    if (url.pathname === '/internal/dm/threads' && request.method === 'GET') {
      return Response.json(this.dms.threads());
    }

    return new Response('Not Found', { status: 404 });
  }

  // ── WebSocket Hibernation handlers ─────────────────────────────────────────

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
    if (!envelope) return;
    const { t, id, d } = envelope;
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    if (session?.isOutdated && isWriting(t)) {
      send(ws, WsServerEvents.ERROR, { code: 'UPDATE_REQUIRED', message: UPDATE_REQUIRED }, id);
      return;
    }

    switch (t) {
      case WsClientEvents.DM_SEND:
        await this.handleDmSend(ws, d, id);
        break;
      case WsClientEvents.DM_HISTORY_FETCH:
        this.handleDmHistoryFetch(ws, d);
        break;
      case WsClientEvents.DM_READ_MARK:
        this.handleDmReadMark(d);
        break;
      case WsClientEvents.DM_DELETE_THREAD:
        this.handleDmDeleteThread(ws, d);
        break;
      default:
        break;
    }
  }

  webSocketClose(ws: WebSocket): void {
    ws.close();
  }

  webSocketError(ws: WebSocket, error: unknown): void {
    console.error('UserDO WebSocket error', error);
    ws.close();
  }

  // ── Device Linking ────────────────────────────────────────────────────────

  private async handleDeviceLink(
    request: Request,
    url: URL,
  ): Promise<{ status: number; body: Record<string, unknown> } | null> {
    const now = Date.now();
    const address = url.searchParams.get('address') ?? '';
    const action = url.pathname.replace('/internal/device-link/', '');
    if (action === 'status' && request.method === 'GET') {
      return this.links.status(url.searchParams.get('sessionId') ?? '', now);
    }
    if (request.method !== 'POST') return null;

    const body: unknown = await request.json();
    switch (action) {
      case 'init': {
        const result = this.links.init(body as DeviceLinkInitRequest, address, now);
        if (result.status === 200) {
          await this.ctx.storage.setAlarm(now + LINK_LIFETIME_MS + 1000);
        }
        return result;
      }
      case 'claim':
        return this.links.claim(body as DeviceLinkClaimRequest, address, now);
      case 'approve':
        return this.links.approve(body as DeviceLinkApproveRequest, now);
      case 'reject':
        return this.links.reject((body as { sessionId: string }).sessionId);
      default:
        return null;
    }
  }

  // ── DM Handlers ───────────────────────────────────────────────────────────

  private async handleDmSend(ws: WebSocket, rawData: unknown, id?: string): Promise<void> {
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    if (!session?.userId) return;
    const refuse = (code: string, message: string): void =>
      send(ws, WsServerEvents.ERROR, { code, message }, id);

    const parsed = DmSendSchema.safeParse(rawData);
    if (!parsed.success || !USER_ID.test(parsed.data.toUserId)) {
      refuse('INVALID_PAYLOAD', 'Geçersiz DM verisi');
      return;
    }
    const { toUserId, content, peerName, peerColor } = parsed.data;
    if (toUserId === session.userId) {
      refuse('INVALID_PAYLOAD', 'Kendine mesaj gönderemezsin');
      return;
    }

    const now = Date.now();
    if (!this.sendLimiter.allows(session.userId, now)) {
      send(ws, WsServerEvents.RATE_LIMITED, { retryAfterMs: 60_000 }, id);
      return;
    }

    const sent = id ? this.dms.findSent(toUserId, id, now) : null;
    if (sent) {
      // Our answer to the first attempt was lost.
      send(ws, WsServerEvents.DM_NEW, sent, id);
      return;
    }

    const message = this.dms.createMessage(
      { userId: session.userId, name: session.displayName, color: session.color },
      toUserId,
      content,
      now,
    );
    const answer = await this.deliver(message);
    if (answer === 'refused') {
      refuse('DM_NOT_ALLOWED', 'Bu kişiye yazmak için ortak bir grubunuz olmalı');
      return;
    }
    if (answer === 'failed') {
      refuse('DM_NOT_DELIVERED', 'Mesaj iletilemedi, tekrar dene');
      return;
    }

    this.dms.saveSent(message, { name: peerName, color: peerColor }, id);
    this.broadcast(WsServerEvents.DM_NEW, message, id);
  }

  /** The receiver decides first, so our own copy never shows a message they did not get. */
  private async deliver(message: DmMessage): Promise<'accepted' | 'refused' | 'failed'> {
    const receiver = this.env.USER_DO.get(this.env.USER_DO.idFromName(message.toUserId));
    const delivery: DmDelivery = { message, senderGroupIds: this.dms.groupIds() };
    try {
      const res = await receiver.fetch('http://do/internal/dm/deliver', {
        method: 'POST',
        body: JSON.stringify(delivery),
      });
      if (!res.ok) return 'failed';
      const { accepted } = (await res.json()) as { accepted: boolean };
      return accepted ? 'accepted' : 'refused';
    } catch (err) {
      console.error('DM delivery failed:', err);
      return 'failed';
    }
  }

  private handleDmHistoryFetch(ws: WebSocket, rawData: unknown): void {
    const parsed = DmHistorySchema.safeParse(rawData);
    if (!parsed.success) return;
    const { peerId, before, limit } = parsed.data;
    send(ws, WsServerEvents.HISTORY_DATA, {
      peerId,
      ...this.dms.history(peerId, before, limit),
    });
  }

  /** Deletes our copy of a conversation. This object belongs to one user, so nobody else's. */
  private handleDmDeleteThread(ws: WebSocket, rawData: unknown): void {
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    const parsed = DmDeleteThreadPayloadSchema.safeParse(rawData);
    // Every message here has our own id on one side, so deleting by it would delete them all.
    if (!session?.userId || !parsed.success || parsed.data.peerId === session.userId) return;

    this.dms.deleteThread(parsed.data.peerId);
    this.broadcast(WsServerEvents.DM_THREAD_DELETED, { peerId: parsed.data.peerId });
  }

  private handleDmReadMark(rawData: unknown): void {
    const parsed = DmReadMarkSchema.safeParse(rawData);
    if (!parsed.success) return;
    const { peerId, lastReadId } = parsed.data;
    this.dms.markRead(peerId, lastReadId);
    this.broadcast(WsServerEvents.DM_READ, { peerId, lastReadId });
  }
}
