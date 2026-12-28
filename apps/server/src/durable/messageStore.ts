import { encodeTime } from 'ulidx';
import {
  isE2EEMessage,
  isSealed,
  type Attachment,
  type Message,
  type Poll,
  type PollDraft,
} from '@echo/shared';
import { parseAttachments, removeAttachment, storedAttachmentIds } from './attachments';
import { PollStore } from './pollStore';
import { firstRow, type Sql } from './sql';

/** How long a message sent again is recognised as the same one. */
const RESEND_WINDOW_MS = 15 * 60_000;
const QUOTE_LENGTH = 100;

export interface NewMessage {
  id: string;
  clientId?: string;
  channelId: string;
  authorId: string;
  authorName: string;
  content: string;
  attachments: Attachment[];
  replyTo: string | null;
  threadId: string | null;
  createdAt: number;
  poll?: PollDraft;
}

type Page = { messages: Message[]; hasMore: boolean };

/** Written messages of a group. Ids are ULIDs, so sorting by id sorts by time. */
export class MessageStore {
  readonly polls: PollStore;

  constructor(private readonly sql: Sql) {
    this.polls = new PollStore(sql);
  }

  prepare(): void {
    this.polls.prepare();
    try {
      this.sql.exec(`ALTER TABLE messages ADD COLUMN client_id TEXT`);
    } catch {
      // Column already exists
    }
  }

  find(id: string, channelId: string): Record<string, unknown> | null {
    return firstRow(
      this.sql.exec(
        `SELECT * FROM messages WHERE id = ? AND channel_id = ? AND deleted = 0`,
        id,
        channelId,
      ),
    );
  }

  /** The message an earlier attempt with the same client id has stored. */
  findSent(authorId: string, channelId: string, clientId: string, now: number): Message | null {
    const row = firstRow(
      this.sql.exec(
        `SELECT * FROM messages WHERE channel_id = ? AND id > ? AND client_id = ? AND author_id = ? LIMIT 1`,
        channelId,
        encodeTime(now - RESEND_WINDOW_MS, 10),
        clientId,
        authorId,
      ),
    );
    if (!row) return null;
    const id = String(row.id);
    return toMessage(row, {}, this.polls.of([id])[id]);
  }

  add(message: NewMessage): Message {
    const quoted = message.replyTo ? this.find(message.replyTo, message.channelId) : null;
    const quotedText = quoted ? String(quoted.content) : '';
    const replyToAuthorName = quoted ? String(quoted.author_name) : null;
    // The start of an encrypted text cannot be decrypted; its reply carries the quote itself.
    const isReadable = !isE2EEMessage(quotedText) && !isSealed(quotedText);
    const replyToContent = quoted && isReadable ? quotedText.slice(0, QUOTE_LENGTH) : null;

    this.sql.exec(
      `INSERT INTO messages (id, channel_id, author_id, author_name, content, reply_to, reply_to_author_name, reply_to_content, attachments_json, created_at, deleted, thread_id, client_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      message.id,
      message.channelId,
      message.authorId,
      message.authorName,
      message.content,
      message.replyTo,
      replyToAuthorName,
      replyToContent,
      JSON.stringify(message.attachments),
      message.createdAt,
      message.threadId,
      message.clientId ?? null,
    );
    const poll = message.poll && this.polls.add(message.id, message.poll, message.createdAt);
    return {
      id: message.id,
      channelId: message.channelId,
      authorId: message.authorId,
      authorName: message.authorName,
      content: message.content,
      replyTo: message.replyTo,
      replyToAuthorName,
      replyToContent,
      attachments: message.attachments,
      createdAt: message.createdAt,
      editedAt: null,
      deleted: false,
      reactions: {},
      threadId: message.threadId,
      threadCount: 0,
      threadLastReplyAt: null,
      ...(poll && { poll }),
    };
  }

  /** Counts an answer; returns the new count for the badge on the first message. */
  countReply(threadId: string, by: 1 | -1, repliedAt?: number): number {
    const row = firstRow(
      this.sql.exec(
        `UPDATE messages SET thread_count = MAX(0, COALESCE(thread_count, 0) + ?),
           thread_last_reply_at = COALESCE(?, thread_last_reply_at)
         WHERE id = ? RETURNING thread_count`,
        by,
        repliedAt ?? null,
        threadId,
      ),
    );
    return Number(row?.thread_count ?? 0);
  }

  edit(id: string, content: string, now: number): void {
    this.sql.exec(`UPDATE messages SET content = ?, edited_at = ? WHERE id = ?`, content, now, id);
  }

  /** The text, its quotes, its reactions and its files are erased; an empty row stays behind. */
  erase(row: Record<string, unknown>): void {
    const id = String(row.id);
    const channelId = String(row.channel_id);
    this.sql.exec(
      `UPDATE messages SET deleted = 1, content = '', attachments_json = '[]', reply_to_content = NULL WHERE id = ?`,
      id,
    );
    this.sql.exec(
      `UPDATE messages SET reply_to_content = NULL
       WHERE channel_id = ? AND id > ? AND reply_to = ? AND reply_to_content IS NOT NULL`,
      channelId,
      id,
      id,
    );
    this.sql.exec(`DELETE FROM reactions WHERE message_id = ?`, id);
    this.polls.erase(id);
    for (const fileId of storedAttachmentIds(parseAttachments(row.attachments_json))) {
      this.eraseFile(fileId, String(row.author_id));
    }
  }

  history(channelId: string, before: string | undefined, limit: number): Page {
    return this.page(`(thread_id IS NULL OR thread_id = '')`, [channelId], before, limit);
  }

  thread(channelId: string, threadId: string, before: string | undefined, limit: number): Page {
    return this.page(`thread_id = ?`, [channelId, threadId], before, limit);
  }

  reactions(messageId: string): Record<string, string[]> {
    return this.reactionsOf([messageId])[messageId] ?? {};
  }

  /** A message can name any file, so only its author's own file goes, and only when unused. */
  private eraseFile(fileId: string, authorId: string): void {
    const file = firstRow(
      this.sql.exec(`SELECT uploaded_by FROM attachments WHERE id = ?`, fileId),
    );
    if (!file || (file.uploaded_by !== '' && file.uploaded_by !== authorId)) return;
    const isUsed = firstRow(
      this.sql.exec(
        `SELECT id FROM messages WHERE deleted = 0 AND instr(attachments_json, ?) > 0 LIMIT 1`,
        fileId,
      ),
    );
    if (!isUsed) removeAttachment(this.sql, fileId);
  }

  private page(
    condition: string,
    bindings: string[],
    before: string | undefined,
    limit: number,
  ): Page {
    const older = before ? 'AND id < ?' : '';
    const rows = [
      ...this.sql.exec(
        `SELECT * FROM messages WHERE channel_id = ? AND ${condition} ${older} AND deleted = 0
         ORDER BY id DESC LIMIT ?`,
        ...bindings,
        ...(before ? [before] : []),
        limit + 1,
      ),
    ];
    const hasMore = rows.length > limit;
    const shown = rows.slice(0, limit).reverse();
    const ids = shown.map((r) => String(r.id));
    const reactions = this.reactionsOf(ids);
    const polls = this.polls.of(ids);
    const messages = shown.map((r) => {
      const id = String(r.id);
      return toMessage(r, reactions[id] ?? {}, polls[id]);
    });
    return { messages, hasMore };
  }

  private reactionsOf(messageIds: string[]): Record<string, Record<string, string[]>> {
    const byMessage: Record<string, Record<string, string[]>> = {};
    if (messageIds.length === 0) return byMessage;
    const rows = this.sql.exec(
      `SELECT message_id, user_id, emoji FROM reactions WHERE message_id IN (${messageIds.map(() => '?').join(',')})`,
      ...messageIds,
    );
    for (const row of rows) {
      const byEmoji = (byMessage[String(row.message_id)] ??= {});
      (byEmoji[String(row.emoji)] ??= []).push(String(row.user_id));
    }
    return byMessage;
  }
}

function toMessage(
  row: Record<string, unknown>,
  reactions: Record<string, string[]>,
  poll?: Poll,
): Message {
  const text = (value: unknown): string | null => (value == null ? null : String(value));
  return {
    id: String(row.id),
    channelId: String(row.channel_id),
    authorId: String(row.author_id),
    authorName: String(row.author_name),
    content: String(row.content),
    replyTo: text(row.reply_to),
    replyToAuthorName: text(row.reply_to_author_name),
    replyToContent: text(row.reply_to_content),
    attachments: parseAttachments(row.attachments_json),
    createdAt: Number(row.created_at),
    editedAt: row.edited_at == null ? null : Number(row.edited_at),
    deleted: Boolean(row.deleted),
    reactions,
    externalSource: row.external_source === 'discord' ? 'discord' : undefined,
    externalAvatarUrl: text(row.external_avatar_url) || undefined,
    threadId: text(row.thread_id),
    threadCount: Number(row.thread_count ?? 0),
    threadLastReplyAt: row.thread_last_reply_at == null ? null : Number(row.thread_last_reply_at),
    ...(poll && { poll }),
  };
}
