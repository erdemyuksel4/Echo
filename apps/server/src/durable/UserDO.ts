import { DurableObject } from 'cloudflare:workers';
import { WsClientEvents, WsServerEvents } from '@echo/shared';
import type { WsEnvelope, DmMessage, DmThread } from '@echo/shared';
import {
  ClientDmSendPayloadSchema as DmSendSchema,
  ClientDmHistoryFetchPayloadSchema as DmHistorySchema,
  ClientDmReadMarkPayloadSchema as DmReadMarkSchema,
  DmDeleteThreadPayloadSchema,
} from '@echo/shared';
import type { Env } from '../index';

interface UserSessionAttachment {
  userId: string;
  displayName: string;
  color: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function generateId(): string {
  // ULID-compatible timestamp prefix + random suffix
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`.toUpperCase();
}

function send(ws: WebSocket, t: string, d: unknown): void {
  try {
    ws.send(JSON.stringify({ v: 1, t, d }));
  } catch {
    // socket closed
  }
}

// ── UserDO ───────────────────────────────────────────────────────────────────

export class UserDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = this.ctx.storage.sql;
    this.initDatabase();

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

      CREATE TABLE IF NOT EXISTS created_groups (
        group_id   TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL
      );
    `);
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

    if (url.pathname === '/internal/device-link/init' && request.method === 'POST') {
      const now = Date.now();
      // Clean expired sessions
      this.sql.exec(`DELETE FROM device_links WHERE expires_at < ?`, now);

      const body = (await request.json()) as { tempPublicKeyHex: string; deviceInfo?: string };
      const sessionId = generateId();

      // Generate a unique 6-digit link code (e.g. 849213)
      let linkCode = '';
      let attempts = 0;
      while (attempts < 10) {
        const rand = Math.floor(100000 + Math.random() * 900000).toString();
        const existing = [
          ...this.sql.exec(`SELECT session_id FROM device_links WHERE link_code = ?`, rand),
        ];
        if (existing.length === 0) {
          linkCode = rand;
          break;
        }
        attempts++;
      }
      if (!linkCode) {
        linkCode = Math.floor(100000 + Math.random() * 900000).toString();
      }

      const formattedCode = `${linkCode.slice(0, 3)}-${linkCode.slice(3)}`;
      const expiresAt = now + 5 * 60 * 1000; // 5 minutes TTL

      this.sql.exec(
        `INSERT INTO device_links (
          session_id, link_code, temp_public_key, target_device, status, created_at, expires_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
        sessionId,
        linkCode,
        body.tempPublicKeyHex,
        body.deviceInfo || 'Yeni Cihaz',
        now,
        expiresAt,
      );

      return Response.json({
        sessionId,
        linkCode: formattedCode,
        expiresAt,
      });
    }

    if (url.pathname === '/internal/device-link/claim' && request.method === 'POST') {
      const now = Date.now();
      const body = (await request.json()) as {
        linkCode: string;
        claimerDisplayName: string;
        claimerDeviceInfo?: string;
      };

      const cleanCode = body.linkCode.replace(/[^0-9]/g, '');
      const rows = [
        ...this.sql.exec(
          `SELECT * FROM device_links WHERE link_code = ? AND expires_at > ?`,
          cleanCode,
          now,
        ),
      ];

      if (rows.length === 0) {
        return Response.json({ error: 'Geçersiz veya süresi dolmuş kod' }, { status: 404 });
      }

      const row = rows[0]!;
      const sessionId = row.session_id as string;

      this.sql.exec(
        `UPDATE device_links SET status = 'claimed', claimer_name = ?, claimer_device = ? WHERE session_id = ?`,
        body.claimerDisplayName,
        body.claimerDeviceInfo || 'Echo Masaüstü',
        sessionId,
      );

      return Response.json({
        sessionId,
        targetTempPublicKeyHex: row.temp_public_key as string,
        targetDeviceInfo: row.target_device as string,
        expiresAt: row.expires_at as number,
      });
    }

    if (url.pathname === '/internal/device-link/approve' && request.method === 'POST') {
      const now = Date.now();
      const body = (await request.json()) as {
        sessionId: string;
        claimerTempPublicKeyHex: string;
        encryptedPayload: { iv: string; cipherText: string };
      };

      const rows = [
        ...this.sql.exec(
          `SELECT * FROM device_links WHERE session_id = ? AND expires_at > ?`,
          body.sessionId,
          now,
        ),
      ];

      if (rows.length === 0) {
        return Response.json({ error: 'Oturum bulunamadı veya süresi doldu' }, { status: 404 });
      }

      this.sql.exec(
        `UPDATE device_links
         SET status = 'approved',
             claimer_pubkey = ?,
             encrypted_payload = ?,
             iv = ?
         WHERE session_id = ?`,
        body.claimerTempPublicKeyHex,
        body.encryptedPayload.cipherText,
        body.encryptedPayload.iv,
        body.sessionId,
      );

      return Response.json({ success: true });
    }

    if (url.pathname === '/internal/device-link/reject' && request.method === 'POST') {
      const body = (await request.json()) as { sessionId: string };
      this.sql.exec(
        `UPDATE device_links SET status = 'rejected' WHERE session_id = ?`,
        body.sessionId,
      );
      return Response.json({ success: true });
    }

    if (url.pathname === '/internal/device-link/status' && request.method === 'GET') {
      const now = Date.now();
      const sessionId = url.searchParams.get('sessionId') || '';
      const rows = [...this.sql.exec(`SELECT * FROM device_links WHERE session_id = ?`, sessionId)];

      if (rows.length === 0) {
        return Response.json({ error: 'Oturum bulunamadı' }, { status: 404 });
      }

      const row = rows[0]!;
      const expiresAt = row.expires_at as number;
      let status = row.status as string;

      if (expiresAt <= now && status !== 'approved') {
        status = 'expired';
      }

      return Response.json({
        sessionId: row.session_id,
        status,
        expiresAt,
        targetDeviceInfo: row.target_device,
        claimerDisplayName: row.claimer_name || undefined,
        claimerDeviceInfo: row.claimer_device || undefined,
        claimerTempPublicKeyHex: row.claimer_pubkey || undefined,
        encryptedPayload:
          row.encrypted_payload && row.iv
            ? {
                iv: row.iv,
                cipherText: row.encrypted_payload,
              }
            : undefined,
      });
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
      const attachment: UserSessionAttachment = { userId, displayName, color };
      server.serializeAttachment(attachment);

      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    // ── DM: Deliver message from sender DO (called by Worker) ─────────────────

    if (url.pathname === '/internal/dm/deliver' && request.method === 'POST') {
      const msg = (await request.json()) as DmMessage;
      // Store in our local dm_messages table
      this.sql.exec(
        `INSERT OR IGNORE INTO dm_messages
          (id, from_user_id, to_user_id, from_name, from_color, content, created_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
        msg.id,
        msg.fromUserId,
        msg.toUserId,
        msg.fromName,
        msg.fromColor,
        msg.content,
        msg.createdAt,
      );
      // Update thread (peer = the sender)
      const peerId = msg.fromUserId;
      this.sql.exec(
        `INSERT INTO dm_threads (peer_id, peer_name, peer_color, last_message_at, last_message_preview, unread_count)
         VALUES (?, ?, ?, ?, ?, 1)
         ON CONFLICT(peer_id) DO UPDATE SET
           peer_name = excluded.peer_name,
           peer_color = excluded.peer_color,
           last_message_at = excluded.last_message_at,
           last_message_preview = excluded.last_message_preview,
           unread_count = unread_count + 1`,
        peerId,
        msg.fromName,
        msg.fromColor,
        msg.createdAt,
        msg.content.slice(0, 100),
      );
      // Push to any connected WebSockets
      for (const ws of this.ctx.getWebSockets()) {
        send(ws, WsServerEvents.DM_NEW, msg);
      }
      return Response.json({ success: true });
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
      const cutoff = Date.now() - 48 * 60 * 60 * 1000;
      const rows = [
        ...this.sql.exec(`SELECT user_id FROM active_users WHERE last_seen >= ?`, cutoff),
      ];
      return Response.json({ userIds: rows.map((r) => r.user_id as string) });
    }

    if (url.pathname === '/internal/notify-update' && request.method === 'POST') {
      const payload = (await request.json()) as { version: string; notes?: string };
      const sockets = this.ctx.getWebSockets();
      for (const ws of sockets) {
        send(ws, WsServerEvents.APP_UPDATE_AVAILABLE, payload);
      }
      return Response.json({ ok: true, delivered: sockets.length });
    }

    // ── DM: Thread list ───────────────────────────────────────────────────────

    if (url.pathname === '/internal/dm/threads' && request.method === 'GET') {
      const rows = [
        ...this.sql.exec(
          `SELECT peer_id, peer_name, peer_color, last_message_at, last_message_preview, unread_count
           FROM dm_threads ORDER BY last_message_at DESC`,
        ),
      ];
      const threads: DmThread[] = rows.map((r) => ({
        peerId: r.peer_id as string,
        peerName: r.peer_name as string,
        peerColor: r.peer_color as string,
        lastMessageAt: r.last_message_at as number,
        lastMessagePreview: (r.last_message_preview as string) ?? '',
        unreadCount: r.unread_count as number,
      }));
      return Response.json(threads);
    }

    // ── DM: History ───────────────────────────────────────────────────────────

    if (url.pathname === '/internal/dm/history' && request.method === 'GET') {
      const peerId = url.searchParams.get('peerId') ?? '';
      const before = url.searchParams.get('before');
      const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '50', 10), 100);

      let rows;
      if (before) {
        rows = [
          ...this.sql.exec(
            `SELECT * FROM dm_messages
             WHERE (from_user_id = ? OR to_user_id = ?)
               AND id < ?
             ORDER BY created_at DESC LIMIT ?`,
            peerId,
            peerId,
            before,
            limit,
          ),
        ];
      } else {
        rows = [
          ...this.sql.exec(
            `SELECT * FROM dm_messages
             WHERE from_user_id = ? OR to_user_id = ?
             ORDER BY created_at DESC LIMIT ?`,
            peerId,
            peerId,
            limit,
          ),
        ];
      }

      const messages: DmMessage[] = rows.reverse().map((r) => ({
        id: r.id as string,
        fromUserId: r.from_user_id as string,
        toUserId: r.to_user_id as string,
        fromName: (r.from_name as string) ?? '',
        fromColor: (r.from_color as string) ?? '#6366f1',
        content: r.content as string,
        attachments: [],
        createdAt: r.created_at as number,
        deleted: (r.deleted as number) === 1,
      }));

      return Response.json({ messages, hasMore: rows.length === limit });
    }

    // ── DM: Read mark ─────────────────────────────────────────────────────────

    if (url.pathname === '/internal/dm/read-mark' && request.method === 'POST') {
      const { peerId, lastReadId } = (await request.json()) as {
        peerId: string;
        lastReadId: string;
      };
      this.sql.exec(
        `INSERT INTO dm_read_state (peer_id, last_read_id) VALUES (?, ?)
         ON CONFLICT(peer_id) DO UPDATE SET last_read_id = excluded.last_read_id`,
        peerId,
        lastReadId,
      );
      this.sql.exec(`UPDATE dm_threads SET unread_count = 0 WHERE peer_id = ?`, peerId);
      return Response.json({ success: true });
    }

    return new Response('Not Found', { status: 404 });
  }

  // ── WebSocket Hibernation handlers ─────────────────────────────────────────

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== 'string') return;
    if (message === 'ping') {
      try {
        ws.send('pong');
      } catch {
        // ignore
      }
      return;
    }

    let envelope: WsEnvelope;
    try {
      envelope = JSON.parse(message) as WsEnvelope;
    } catch {
      return;
    }

    const { t, d } = envelope;

    switch (t) {
      case WsClientEvents.DM_SEND:
        void this.handleDmSend(ws, d);
        break;
      case WsClientEvents.DM_HISTORY_FETCH:
        void this.handleDmHistoryFetch(ws, d);
        break;
      case WsClientEvents.DM_READ_MARK:
        void this.handleDmReadMark(ws, d);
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

  // ── DM Handlers ───────────────────────────────────────────────────────────

  private async handleDmSend(ws: WebSocket, rawData: unknown): Promise<void> {
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    if (!session || !session.userId) return;

    const senderId = session.userId;
    const senderName = session.displayName;
    const senderColor = session.color;

    const parsed = DmSendSchema.safeParse(rawData);
    if (!parsed.success) {
      send(ws, WsServerEvents.ERROR, { code: 'INVALID_PAYLOAD', message: 'Geçersiz DM verisi' });
      return;
    }

    const { toUserId, content } = parsed.data;

    // Common group check is done in Worker before WS connection; trust the connection here.
    // Build message
    const msgId = generateId();
    const now = Date.now();

    const dmMsg: DmMessage = {
      id: msgId,
      fromUserId: senderId,
      toUserId,
      fromName: senderName ?? 'Bilinmiyor',
      fromColor: senderColor ?? '#6366f1',
      content,
      attachments: [],
      createdAt: now,
      deleted: false,
    };

    // Save to sender's own storage
    this.sql.exec(
      `INSERT OR IGNORE INTO dm_messages
        (id, from_user_id, to_user_id, from_name, from_color, content, created_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      dmMsg.id,
      dmMsg.fromUserId,
      dmMsg.toUserId,
      dmMsg.fromName,
      dmMsg.fromColor,
      dmMsg.content,
      dmMsg.createdAt,
    );

    // Update sender's thread (peer = receiver)
    this.sql.exec(
      `INSERT INTO dm_threads (peer_id, peer_name, peer_color, last_message_at, last_message_preview, unread_count)
       VALUES (?, ?, ?, ?, ?, 0)
       ON CONFLICT(peer_id) DO UPDATE SET
         last_message_at = excluded.last_message_at,
         last_message_preview = excluded.last_message_preview`,
      toUserId,
      // Receiver's name/color is unknown here; will be updated when receiver's snapshot comes
      toUserId,
      '#6366f1',
      now,
      content.slice(0, 100),
    );

    // Echo back to sender
    send(ws, WsServerEvents.DM_NEW, dmMsg);

    // Deliver to receiver's UserDO via internal HTTP
    const receiverStub = this.env.USER_DO.get(this.env.USER_DO.idFromName(toUserId));
    void receiverStub.fetch(
      new Request(`http://user-do/internal/dm/deliver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dmMsg),
      }),
    );
  }

  private handleDmHistoryFetch(ws: WebSocket, rawData: unknown): void {
    const parsed = DmHistorySchema.safeParse(rawData);
    if (!parsed.success) return;

    const { peerId, before, limit } = parsed.data;

    let rows;
    if (before) {
      rows = [
        ...this.sql.exec(
          `SELECT * FROM dm_messages
           WHERE (from_user_id = ? OR to_user_id = ?)
             AND id < ?
           ORDER BY created_at DESC LIMIT ?`,
          peerId,
          peerId,
          before,
          limit,
        ),
      ];
    } else {
      rows = [
        ...this.sql.exec(
          `SELECT * FROM dm_messages
           WHERE from_user_id = ? OR to_user_id = ?
           ORDER BY created_at DESC LIMIT ?`,
          peerId,
          peerId,
          limit,
        ),
      ];
    }

    const messages: DmMessage[] = rows.reverse().map((r) => ({
      id: r.id as string,
      fromUserId: r.from_user_id as string,
      toUserId: r.to_user_id as string,
      fromName: (r.from_name as string) ?? '',
      fromColor: (r.from_color as string) ?? '#6366f1',
      content: r.content as string,
      attachments: [],
      createdAt: r.created_at as number,
      deleted: (r.deleted as number) === 1,
    }));

    send(ws, WsServerEvents.HISTORY_DATA, {
      peerId,
      messages,
      hasMore: rows.length === limit,
    });
  }

  /** Deletes our copy of a conversation. This object belongs to one user, so nobody else's. */
  private handleDmDeleteThread(ws: WebSocket, rawData: unknown): void {
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    const parsed = DmDeleteThreadPayloadSchema.safeParse(rawData);
    // Every message here has our own id on one side, so deleting by it would delete them all.
    if (!session?.userId || !parsed.success || parsed.data.peerId === session.userId) return;

    const { peerId } = parsed.data;
    this.sql.exec(
      `DELETE FROM dm_messages WHERE from_user_id = ? OR to_user_id = ?`,
      peerId,
      peerId,
    );
    this.sql.exec(`DELETE FROM dm_threads WHERE peer_id = ?`, peerId);
    this.sql.exec(`DELETE FROM dm_read_state WHERE peer_id = ?`, peerId);
    for (const socket of this.ctx.getWebSockets()) {
      send(socket, WsServerEvents.DM_THREAD_DELETED, { peerId });
    }
  }

  private handleDmReadMark(ws: WebSocket, rawData: unknown): void {
    const session = ws.deserializeAttachment() as UserSessionAttachment | null;
    if (!session || !session.userId) return;

    const parsed = DmReadMarkSchema.safeParse(rawData);
    if (!parsed.success) return;

    const { peerId, lastReadId } = parsed.data;

    this.sql.exec(
      `INSERT INTO dm_read_state (peer_id, last_read_id) VALUES (?, ?)
       ON CONFLICT(peer_id) DO UPDATE SET last_read_id = excluded.last_read_id`,
      peerId,
      lastReadId,
    );
    this.sql.exec(`UPDATE dm_threads SET unread_count = 0 WHERE peer_id = ?`, peerId);

    send(ws, WsServerEvents.DM_READ, { peerId, lastReadId });
  }
}
