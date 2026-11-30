import { createRequire } from 'node:module';
import { describe, it, expect, beforeEach } from 'vitest';
import { purgeDiscordMessages } from '../src/durable/discordPurge';

// node:sqlite is loaded through require because Vite cannot resolve it as an import.
interface Statement {
  all(...bindings: (string | number)[]): Record<string, unknown>[];
}
interface Database {
  exec(query: string): void;
  prepare(query: string): Statement;
}
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => Database;
};

describe('purgeDiscordMessages', () => {
  let db: Database;
  const sql = {
    exec: (query: string, ...bindings: (string | number)[]) => db.prepare(query).all(...bindings),
  };
  const all = (query: string) => db.prepare(query).all().map((row) => ({ ...row }));

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE messages (
        id TEXT PRIMARY KEY, content TEXT NOT NULL, reply_to TEXT, reply_to_author_name TEXT,
        reply_to_content TEXT, deleted INTEGER NOT NULL DEFAULT 0, thread_id TEXT, external_source TEXT
      );
      CREATE TABLE reactions (message_id TEXT, user_id TEXT, emoji TEXT);

      INSERT INTO messages (id, content, external_source) VALUES ('d1', 'from discord', 'discord');
      INSERT INTO messages (id, content, external_source, deleted) VALUES ('d2', 'hidden', 'discord', 1);
      INSERT INTO messages (id, content) VALUES ('e1', 'native');
      INSERT INTO messages (id, content, reply_to, reply_to_author_name, reply_to_content)
        VALUES ('e2', 'reply to discord', 'd1', 'Someone', 'from discord');
      INSERT INTO messages (id, content, reply_to, reply_to_author_name, reply_to_content)
        VALUES ('e3', 'reply to native', 'e1', 'Me', 'native');
      INSERT INTO messages (id, content, thread_id) VALUES ('e4', 'thread under discord', 'd1');
      INSERT INTO messages (id, content, thread_id) VALUES ('e5', 'thread under native', 'e1');

      INSERT INTO reactions VALUES ('d1', 'u1', '👍');
      INSERT INTO reactions VALUES ('e1', 'u1', '👍');
    `);
  });

  it('deletes only Discord messages and their reactions', () => {
    expect(purgeDiscordMessages(sql, 1)).toBe(2);
    expect(all(`SELECT id FROM messages ORDER BY id`).map((r) => r.id)).toEqual([
      'e1',
      'e2',
      'e3',
      'e4',
      'e5',
    ]);
    expect(all(`SELECT message_id FROM reactions`)).toEqual([{ message_id: 'e1' }]);
  });

  it('clears quoted Discord text and keeps native quotes', () => {
    purgeDiscordMessages(sql, 1);
    expect(
      all(`SELECT reply_to, reply_to_author_name, reply_to_content FROM messages WHERE id = 'e2'`),
    ).toEqual([{ reply_to: null, reply_to_author_name: null, reply_to_content: null }]);
    expect(all(`SELECT reply_to FROM messages WHERE id = 'e3'`)).toEqual([{ reply_to: 'e1' }]);
  });

  it('moves thread replies of a Discord message back to the channel', () => {
    purgeDiscordMessages(sql, 1);
    expect(all(`SELECT id, thread_id FROM messages WHERE id IN ('e4', 'e5') ORDER BY id`)).toEqual([
      { id: 'e4', thread_id: null },
      { id: 'e5', thread_id: 'e1' },
    ]);
  });

  it('runs only once', () => {
    purgeDiscordMessages(sql, 1);
    expect(purgeDiscordMessages(sql, 2)).toBe(0);
    expect(all(`SELECT applied_at FROM data_migrations`)).toEqual([{ applied_at: 1 }]);
  });
});
