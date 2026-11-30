import { createRequire } from 'node:module';
import { describe, it, expect, beforeEach } from 'vitest';
import { DISCORD_BRIDGE_EPOCH, hideDiscordChannels } from '../src/durable/discordChannels';

// node:sqlite is loaded through require because Vite cannot resolve it as an import.
interface Statement {
  all(...bindings: (string | number | null)[]): Record<string, unknown>[];
}
interface Database {
  exec(query: string): void;
  prepare(query: string): Statement;
}
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => Database;
};

describe('hideDiscordChannels', () => {
  let db: Database;
  const sql = {
    exec: (query: string, ...bindings: (string | number)[]) => db.prepare(query).all(...bindings),
  };
  const before = DISCORD_BRIDGE_EPOCH - 100_000_000;
  const after = DISCORD_BRIDGE_EPOCH + 100_000_000;

  function addChannel(
    id: string,
    type: 'text' | 'voice',
    createdAt: number,
    discordId: string | null,
    checkpoint?: string | null,
  ) {
    db.prepare(
      `INSERT INTO channels (id, type, position, created_at, discord_channel_id) VALUES (?, ?, 7, ?, ?)`,
    ).all(id, type, createdAt, discordId);
    if (checkpoint !== undefined) {
      db.prepare(`INSERT INTO discord_channel_mappings VALUES (?, ?)`).all(id, checkpoint);
    }
  }

  const channel = (id: string) => ({
    ...db.prepare(`SELECT hidden, position FROM channels WHERE id = ?`).all(id)[0],
  });

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE group_meta (created_at INTEGER NOT NULL);
      CREATE TABLE channels (
        id TEXT PRIMARY KEY, type TEXT NOT NULL, position INTEGER NOT NULL, created_at INTEGER NOT NULL,
        discord_channel_id TEXT, hidden INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE discord_channel_mappings (echo_channel_id TEXT PRIMARY KEY, last_discord_msg_id TEXT);
    `);
    db.prepare(`INSERT INTO group_meta VALUES (?)`).all(before);
  });

  it('hides channels created by the sync, with or without imported messages', () => {
    addChannel('empty', 'voice', after, '1', '');
    addChannel('filled', 'text', after, '2', '999');
    expect(hideDiscordChannels(sql, 1)).toBe(2);
    expect(channel('empty').hidden).toBe(1);
    expect(channel('filled').hidden).toBe(1);
  });

  it('keeps native channels that were never linked', () => {
    addChannel('plain', 'text', after, null);
    hideDiscordChannels(sql, 1);
    expect(channel('plain')).toEqual({ hidden: 0, position: 7 });
  });

  it('keeps linked native channels and restores their position', () => {
    addChannel('default-text', 'text', before, '1', '999');
    addChannel('default-voice', 'voice', before, '2', null);
    addChannel('matched-later', 'voice', after, '3', null);
    expect(hideDiscordChannels(sql, 1)).toBe(0);
    expect(channel('default-text')).toEqual({ hidden: 0, position: 0 });
    expect(channel('default-voice')).toEqual({ hidden: 0, position: 1 });
    expect(channel('matched-later')).toEqual({ hidden: 0, position: 99 });
  });

  it('keeps the default channels of a group created after the bridge', () => {
    db.exec(`DELETE FROM group_meta`);
    db.prepare(`INSERT INTO group_meta VALUES (?)`).all(after);
    addChannel('default-text', 'text', after, '1', '999');
    expect(hideDiscordChannels(sql, 1)).toBe(0);
  });

  it('runs only once', () => {
    hideDiscordChannels(sql, 1);
    addChannel('later', 'text', after, '1', '');
    expect(hideDiscordChannels(sql, 2)).toBe(0);
    expect(channel('later').hidden).toBe(0);
  });
});
