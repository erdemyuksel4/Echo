import { isSealed, type DmMessage, type DmThread } from '@echo/shared';
import { timeSortedId } from './randomId';
import { firstRow, type Sql } from './sql';

/** How long a message sent again is recognised as the same one. */
const RESEND_WINDOW_MS = 15 * 60_000;
const DEFAULT_COLOR = '#6366f1';

/** Only a whole encrypted message can be opened, so a long one leaves no preview. */
const preview = (content: string): string => {
  if (!isSealed(content)) return content.slice(0, 100);
  return content.length <= 2000 ? content : '';
};

export interface DmPeer {
  name?: string;
  color?: string;
}

/** Conversations of one person. The other side has its own copy in its own object. */
export class DmStore {
  constructor(private readonly sql: Sql) {
    try {
      sql.exec(`ALTER TABLE dm_messages ADD COLUMN client_id TEXT`);
    } catch {
      // Column already exists
    }
  }

  groupIds(): string[] {
    return [...this.sql.exec(`SELECT group_id FROM memberships`)].map((r) => String(r.group_id));
  }

  /**
   * Somebody may write to this person when they are in a group together or have a conversation
   * already, so leaving a group does not cut off a friend.
   */
  mayReceiveFrom(senderId: string, senderGroupIds: string[]): boolean {
    if (firstRow(this.sql.exec(`SELECT peer_id FROM dm_threads WHERE peer_id = ?`, senderId))) {
      return true;
    }
    const own = new Set(this.groupIds().map((id) => id.toLowerCase()));
    return senderGroupIds.some((id) => own.has(id.toLowerCase()));
  }

  createMessage(
    from: { userId: string; name: string; color: string },
    toUserId: string,
    content: string,
    now: number,
  ): DmMessage {
    return {
      id: timeSortedId(now),
      fromUserId: from.userId,
      toUserId,
      fromName: from.name,
      fromColor: from.color,
      content,
      attachments: [],
      createdAt: now,
      deleted: false,
    };
  }

  /** The message an earlier attempt with the same client id has stored. */
  findSent(toUserId: string, clientId: string, now: number): DmMessage | null {
    const row = firstRow(
      this.sql.exec(
        `SELECT * FROM dm_messages WHERE to_user_id = ? AND created_at > ? AND client_id = ? LIMIT 1`,
        toUserId,
        now - RESEND_WINDOW_MS,
        clientId,
      ),
    );
    return row ? toMessage(row) : null;
  }

  saveSent(message: DmMessage, peer: DmPeer, clientId: string | undefined): void {
    this.insert(message, clientId);
    this.sql.exec(
      `INSERT INTO dm_threads (peer_id, peer_name, peer_color, last_message_at, last_message_preview, unread_count)
       VALUES (?, ?, ?, ?, ?, 0)
       ON CONFLICT(peer_id) DO UPDATE SET
         peer_name = CASE WHEN peer_name IN ('', peer_id) THEN excluded.peer_name ELSE peer_name END,
         last_message_at = excluded.last_message_at,
         last_message_preview = excluded.last_message_preview`,
      message.toUserId,
      peer.name ?? message.toUserId,
      peer.color ?? DEFAULT_COLOR,
      message.createdAt,
      preview(message.content),
    );
  }

  saveReceived(message: DmMessage): void {
    this.insert(message);
    this.sql.exec(
      `INSERT INTO dm_threads (peer_id, peer_name, peer_color, last_message_at, last_message_preview, unread_count)
       VALUES (?, ?, ?, ?, ?, 1)
       ON CONFLICT(peer_id) DO UPDATE SET
         peer_name = excluded.peer_name,
         peer_color = excluded.peer_color,
         last_message_at = excluded.last_message_at,
         last_message_preview = excluded.last_message_preview,
         unread_count = unread_count + 1`,
      message.fromUserId,
      message.fromName,
      message.fromColor,
      message.createdAt,
      preview(message.content),
    );
  }

  threads(): DmThread[] {
    const rows = this.sql.exec(
      `SELECT peer_id, peer_name, peer_color, last_message_at, last_message_preview, unread_count
       FROM dm_threads ORDER BY last_message_at DESC`,
    );
    return [...rows].map((r) => ({
      peerId: String(r.peer_id),
      peerName: String(r.peer_name),
      peerColor: String(r.peer_color),
      lastMessageAt: Number(r.last_message_at),
      lastMessagePreview: String(r.last_message_preview ?? ''),
      unreadCount: Number(r.unread_count),
    }));
  }

  history(
    peerId: string,
    before: string | undefined,
    limit: number,
  ): { messages: DmMessage[]; hasMore: boolean } {
    const rows = [
      ...this.sql.exec(
        `SELECT * FROM dm_messages
         WHERE (from_user_id = ? OR to_user_id = ?) AND (? IS NULL OR id < ?)
         ORDER BY created_at DESC, id DESC LIMIT ?`,
        peerId,
        peerId,
        before ?? null,
        before ?? null,
        limit + 1,
      ),
    ];
    const hasMore = rows.length > limit;
    return { messages: rows.slice(0, limit).reverse().map(toMessage), hasMore };
  }

  markRead(peerId: string, lastReadId: string): void {
    this.sql.exec(
      `INSERT INTO dm_read_state (peer_id, last_read_id) VALUES (?, ?)
       ON CONFLICT(peer_id) DO UPDATE SET last_read_id = excluded.last_read_id`,
      peerId,
      lastReadId,
    );
    this.sql.exec(`UPDATE dm_threads SET unread_count = 0 WHERE peer_id = ?`, peerId);
  }

  deleteThread(peerId: string): void {
    this.sql.exec(
      `DELETE FROM dm_messages WHERE from_user_id = ? OR to_user_id = ?`,
      peerId,
      peerId,
    );
    this.sql.exec(`DELETE FROM dm_threads WHERE peer_id = ?`, peerId);
    this.sql.exec(`DELETE FROM dm_read_state WHERE peer_id = ?`, peerId);
  }

  private insert(message: DmMessage, clientId?: string): void {
    this.sql.exec(
      `INSERT OR IGNORE INTO dm_messages
        (id, from_user_id, to_user_id, from_name, from_color, content, created_at, deleted, client_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      message.id,
      message.fromUserId,
      message.toUserId,
      message.fromName,
      message.fromColor,
      message.content,
      message.createdAt,
      clientId ?? null,
    );
  }
}

function toMessage(row: Record<string, unknown>): DmMessage {
  return {
    id: String(row.id),
    fromUserId: String(row.from_user_id),
    toUserId: String(row.to_user_id),
    fromName: String(row.from_name ?? ''),
    fromColor: String(row.from_color ?? DEFAULT_COLOR),
    content: String(row.content),
    attachments: [],
    createdAt: Number(row.created_at),
    deleted: row.deleted === 1,
  };
}
