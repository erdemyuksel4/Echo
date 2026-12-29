import {
  GroupSettingsSchema,
  type Ban,
  type ClientGroupSettingsPayload,
  type GroupSettings,
  type Permission,
  type Silences,
} from '@echo/shared';
import { firstRow, type Sql } from './sql';

/** What each setting needs, so that inviting and editing can be given to different people. */
export function neededFor(change: ClientGroupSettingsPayload): Permission[] {
  const { isJoinPaused, ...rest } = change;
  return [
    ...(isJoinPaused === undefined ? [] : (['manageGroup'] as const)),
    ...(Object.values(rest).some((value) => value !== undefined) ? (['editGroup'] as const) : []),
  ];
}

/** The group's settings, and who may not write or come back. */
export class GroupSettingsStore {
  /** Last message of each person; forgotten when the object sleeps, which only helps them. */
  private readonly lastSent = new Map<string, number>();

  constructor(private readonly sql: Sql) {}

  prepare(): void {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS group_settings (id INTEGER PRIMARY KEY, data TEXT NOT NULL)`,
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS silences (user_id TEXT PRIMARY KEY, until INTEGER NOT NULL)`,
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS bans (
        user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL, banned_by TEXT NOT NULL,
        banned_at INTEGER NOT NULL
      )`,
    );
  }

  read(): GroupSettings {
    const row = firstRow(this.sql.exec(`SELECT data FROM group_settings WHERE id = 1`));
    return GroupSettingsSchema.parse(row ? JSON.parse(String(row.data)) : {});
  }

  change({ name, ...change }: ClientGroupSettingsPayload): void {
    if (name) this.sql.exec(`UPDATE group_meta SET name = ?`, name);
    if (Object.keys(change).length === 0) return;
    this.sql.exec(
      `INSERT INTO group_settings (id, data) VALUES (1, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      JSON.stringify({ ...this.read(), ...change }),
    );
  }

  /** Which picture members may believe; the picture itself is never stored. */
  photoSig(): string | undefined {
    const row = firstRow(this.sql.exec(`SELECT data FROM group_settings WHERE id = 2`));
    return row ? String(row.data) : undefined;
  }

  allowPhoto(sig: string): void {
    this.sql.exec(`INSERT OR REPLACE INTO group_settings (id, data) VALUES (2, ?)`, sig);
  }

  /** How long this person still has to wait, or 0 when the message may go out. */
  slowModeWait(userId: string, now: number): number {
    const { slowModeSeconds } = this.read();
    const last = this.lastSent.get(userId);
    if (slowModeSeconds === 0 || last === undefined) return 0;
    return Math.max(0, last + slowModeSeconds * 1000 - now);
  }

  noteSent(userId: string, now: number): void {
    this.lastSent.set(userId, now);
  }

  silences(now: number): Silences {
    const rows = [...this.sql.exec(`SELECT user_id, until FROM silences WHERE until > ?`, now)];
    return Object.fromEntries(rows.map((r) => [String(r.user_id), Number(r.until)]));
  }

  isSilenced(userId: string, now: number): boolean {
    return (
      firstRow(
        this.sql.exec(`SELECT until FROM silences WHERE user_id = ? AND until > ?`, userId, now),
      ) !== null
    );
  }

  silence(userId: string, minutes: number, now: number): void {
    this.sql.exec(`DELETE FROM silences WHERE user_id = ? OR until <= ?`, userId, now);
    if (minutes === 0) return;
    this.sql.exec(
      `INSERT INTO silences (user_id, until) VALUES (?, ?)`,
      userId,
      now + minutes * 60_000,
    );
  }

  ban(userId: string, displayName: string, bannedBy: string, now: number): void {
    this.sql.exec(
      `INSERT OR REPLACE INTO bans (user_id, display_name, banned_by, banned_at)
       VALUES (?, ?, ?, ?)`,
      userId,
      displayName,
      bannedBy,
      now,
    );
  }

  unban(userId: string): void {
    this.sql.exec(`DELETE FROM bans WHERE user_id = ?`, userId);
  }

  isBanned(userId: string): boolean {
    return firstRow(this.sql.exec(`SELECT user_id FROM bans WHERE user_id = ?`, userId)) !== null;
  }

  bans(): Ban[] {
    return [...this.sql.exec(`SELECT * FROM bans ORDER BY banned_at DESC`)].map((r) => ({
      userId: String(r.user_id),
      displayName: String(r.display_name),
      bannedAt: Number(r.banned_at),
    }));
  }

  orderChannels(channelIds: string[]): void {
    channelIds.forEach((id, position) =>
      this.sql.exec(
        `UPDATE channels SET position = ? WHERE id = ? AND position != ?`,
        position,
        id,
        position,
      ),
    );
  }
}
