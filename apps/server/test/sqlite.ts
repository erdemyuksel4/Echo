import { createRequire } from 'node:module';
import type { Sql, SqlValue } from '../src/durable/sql';

// node:sqlite is loaded through require because Vite cannot resolve it as an import.
interface Database {
  exec(query: string): void;
  prepare(query: string): { all(...bindings: SqlValue[]): Record<string, unknown>[] };
}
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => Database;
};

/** A real, empty SQLite database with the given tables. */
export function testSql(schema: string): Sql {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return { exec: (query, ...bindings) => db.prepare(query).all(...bindings) };
}

export const INVITES = `
  CREATE TABLE group_meta (id TEXT PRIMARY KEY, name TEXT, created_at INTEGER, owner_id TEXT);
  CREATE TABLE invites (
    code TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL, expires_at INTEGER, max_uses INTEGER,
    uses INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0
  );`;

export const MESSAGES = `
  CREATE TABLE messages (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, author_id TEXT NOT NULL, author_name TEXT NOT NULL,
    content TEXT NOT NULL, reply_to TEXT, created_at INTEGER NOT NULL, edited_at INTEGER,
    deleted INTEGER NOT NULL DEFAULT 0, reply_to_author_name TEXT, reply_to_content TEXT,
    attachments_json TEXT DEFAULT '[]', external_source TEXT, external_avatar_url TEXT,
    thread_id TEXT, thread_count INTEGER DEFAULT 0, thread_last_reply_at INTEGER
  );
  CREATE TABLE reactions (
    message_id TEXT NOT NULL, user_id TEXT NOT NULL, emoji TEXT NOT NULL,
    PRIMARY KEY(message_id, user_id, emoji)
  );
  CREATE TABLE attachments (
    id TEXT PRIMARY KEY, file_name TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL, uploaded_by TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE attachment_chunks (
    attachment_id TEXT NOT NULL, chunk_index INTEGER NOT NULL, data_base64 TEXT NOT NULL,
    PRIMARY KEY(attachment_id, chunk_index)
  );`;

export const USER = `
  CREATE TABLE memberships (group_id TEXT PRIMARY KEY, group_name TEXT NOT NULL, joined_at INTEGER NOT NULL);
  CREATE TABLE dm_threads (
    peer_id TEXT PRIMARY KEY, peer_name TEXT NOT NULL DEFAULT '', peer_color TEXT NOT NULL DEFAULT '#6366f1',
    last_message_at INTEGER NOT NULL DEFAULT 0, last_message_preview TEXT NOT NULL DEFAULT '',
    unread_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE dm_messages (
    id TEXT PRIMARY KEY, from_user_id TEXT NOT NULL, to_user_id TEXT NOT NULL,
    from_name TEXT NOT NULL DEFAULT '', from_color TEXT NOT NULL DEFAULT '#6366f1',
    content TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE dm_read_state (peer_id TEXT PRIMARY KEY, last_read_id TEXT NOT NULL DEFAULT '');
  CREATE TABLE device_links (
    session_id TEXT PRIMARY KEY, link_code TEXT UNIQUE, temp_public_key TEXT NOT NULL,
    target_device TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', claimer_name TEXT,
    claimer_device TEXT, claimer_pubkey TEXT, encrypted_payload TEXT, iv TEXT,
    created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
  );`;
