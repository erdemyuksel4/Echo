import type {
  ClientKeysPublishPayload,
  ClientKeysSharePayload,
  GroupKeyPacket,
  KeyHolder,
  MissingKey,
  ServerKeysStatePayload,
} from '@echo/shared';
import { firstRow, type Sql } from './sql';

/** More are sent once these have been shared. */
const MAX_MISSING = 100;

/**
 * The keys of a group, each encrypted by a member for one other member. This object can open none
 * of them. A new number (epoch) begins whenever somebody who knows the current key has left.
 */
export class KeyStore {
  constructor(private readonly sql: Sql) {}

  prepare(): void {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS group_keys (
      epoch INTEGER PRIMARY KEY,
      key_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      is_stale INTEGER NOT NULL DEFAULT 0
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS key_packets (
      key_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      from_pubkey TEXT NOT NULL,
      packet TEXT NOT NULL,
      PRIMARY KEY(key_id, user_id)
    )`);
  }

  /** What one member needs to know: their own keys, and what they can do for the others. */
  stateFor(userId: string): ServerKeysStatePayload {
    const newest = this.newest();
    const isStale = !newest || newest.isStale;
    return {
      epoch: newest?.epoch ?? 0,
      isStale,
      holders: isStale ? this.members() : [],
      keys: this.keysOf(userId),
      missing: this.missingFor(userId),
    };
  }

  /**
   * Stores a new key. Several apps may try at once; the first one wins, and the others learn of
   * its key. Returns false when this one came too late or does not include its own author.
   */
  publish(author: KeyHolder, { epoch, keyId, packets }: ClientKeysPublishPayload, now: number) {
    const newest = this.newest();
    const isNeeded = !newest || newest.isStale;
    if (!isNeeded || epoch !== (newest?.epoch ?? 0) + 1) return false;
    if (!packets.some((p) => p.userId === author.userId) || this.isKnown(keyId)) return false;

    this.sql.exec(
      `INSERT INTO group_keys (epoch, key_id, created_at) VALUES (?, ?, ?)`,
      epoch,
      keyId,
      now,
    );
    const members = new Set(this.members().map((m) => m.userId));
    for (const { userId, packet } of packets) {
      if (members.has(userId)) this.addPacket(keyId, userId, author.pubkey, packet);
    }
    return true;
  }

  /** Passes keys on to members who have none yet. Returns who received something. */
  share(author: KeyHolder, { packets }: ClientKeysSharePayload): string[] {
    const members = new Set(this.members().map((m) => m.userId));
    const own = new Set(this.keysOf(author.userId).map((k) => k.keyId));
    const receivers = new Set<string>();
    for (const { keyId, userId, packet } of packets) {
      if (!own.has(keyId) || !members.has(userId) || this.hasPacket(keyId, userId)) continue;
      this.addPacket(keyId, userId, author.pubkey, packet);
      receivers.add(userId);
    }
    return [...receivers];
  }

  /** Somebody could not open these, so another member has to pass them on again. */
  forgetBroken(userId: string, keyIds: string[]): void {
    for (const keyId of keyIds) {
      this.sql.exec(`DELETE FROM key_packets WHERE key_id = ? AND user_id = ?`, keyId, userId);
    }
  }

  /** Whoever left still knows the current key, so it must not be used for anything new. */
  memberLeft(userId: string): void {
    this.sql.exec(`DELETE FROM key_packets WHERE user_id = ?`, userId);
    this.sql.exec(
      `UPDATE group_keys SET is_stale = 1 WHERE epoch = (SELECT MAX(epoch) FROM group_keys)`,
    );
  }

  /**
   * Somebody who has just joined should be able to write although nobody with the key is online.
   * Returns whether a new key may be made now.
   */
  replaceFor(userId: string): boolean {
    const [newest] = [
      ...this.sql.exec(`SELECT key_id FROM group_keys ORDER BY epoch DESC LIMIT 1`),
    ];
    if (!newest || this.hasPacket(String(newest.key_id), userId)) return false;
    this.sql.exec(`UPDATE group_keys SET is_stale = 1 WHERE key_id = ?`, String(newest.key_id));
    return true;
  }

  /** Removes keys that were replaced before this time: their last messages are gone as well. */
  removeUnused(before: number): void {
    this.sql.exec(
      `DELETE FROM group_keys WHERE EXISTS
         (SELECT 1 FROM group_keys newer WHERE newer.epoch > group_keys.epoch AND newer.created_at < ?)`,
      before,
    );
    this.sql.exec(`DELETE FROM key_packets WHERE key_id NOT IN (SELECT key_id FROM group_keys)`);
  }

  private newest(): { epoch: number; isStale: boolean } | null {
    const row = firstRow(
      this.sql.exec(`SELECT epoch, is_stale FROM group_keys ORDER BY epoch DESC LIMIT 1`),
    );
    return row && { epoch: Number(row.epoch), isStale: Boolean(row.is_stale) };
  }

  private isKnown(keyId: string): boolean {
    return firstRow(this.sql.exec(`SELECT epoch FROM group_keys WHERE key_id = ?`, keyId)) !== null;
  }

  private hasPacket(keyId: string, userId: string): boolean {
    const rows = this.sql.exec(
      `SELECT key_id FROM key_packets WHERE key_id = ? AND user_id = ?`,
      keyId,
      userId,
    );
    return firstRow(rows) !== null;
  }

  private addPacket(keyId: string, userId: string, fromPubkey: string, packet: string): void {
    this.sql.exec(
      `INSERT OR REPLACE INTO key_packets (key_id, user_id, from_pubkey, packet) VALUES (?, ?, ?, ?)`,
      keyId,
      userId,
      fromPubkey,
      packet,
    );
  }

  private members(): KeyHolder[] {
    return [...this.sql.exec(`SELECT user_id, pubkey FROM members WHERE banned = 0`)].map((r) => ({
      userId: String(r.user_id),
      pubkey: String(r.pubkey),
    }));
  }

  private keysOf(userId: string): GroupKeyPacket[] {
    const rows = this.sql.exec(
      `SELECT k.epoch, k.key_id, p.from_pubkey, p.packet FROM group_keys k
       JOIN key_packets p ON p.key_id = k.key_id WHERE p.user_id = ? ORDER BY k.epoch DESC`,
      userId,
    );
    return [...rows].map((r) => ({
      keyId: String(r.key_id),
      epoch: Number(r.epoch),
      fromPubkey: String(r.from_pubkey),
      packet: String(r.packet),
    }));
  }

  private missingFor(userId: string): MissingKey[] {
    const rows = this.sql.exec(
      `SELECT k.key_id, k.epoch, m.user_id, m.pubkey FROM group_keys k
       JOIN key_packets own ON own.key_id = k.key_id AND own.user_id = ?
       JOIN members m ON m.banned = 0
       LEFT JOIN key_packets p ON p.key_id = k.key_id AND p.user_id = m.user_id
       WHERE p.key_id IS NULL ORDER BY k.epoch DESC LIMIT ${MAX_MISSING}`,
      userId,
    );
    return [...rows].map((r) => ({
      keyId: String(r.key_id),
      epoch: Number(r.epoch),
      userId: String(r.user_id),
      pubkey: String(r.pubkey),
    }));
  }
}
