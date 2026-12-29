import type { Sql } from './sql';

/** A call goes on when everybody is back this soon, for example after a new server version. */
const PAUSE_MS = 30_000;

/** Since when people have been talking in each voice channel. */
export class VoiceCalls {
  constructor(private readonly sql: Sql) {}

  prepare(): void {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS voice_calls (
         channel_id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER
       )`,
    );
  }

  /** Notes whether somebody is in the channel, and says when the running call began. */
  update(channelId: string, hasPeople: boolean, now = Date.now()): number | undefined {
    const [call] = [
      ...this.sql.exec(
        `SELECT started_at, ended_at FROM voice_calls WHERE channel_id = ?`,
        channelId,
      ),
    ] as { started_at: number; ended_at: number | null }[];
    if (!hasPeople) {
      if (call?.ended_at === null) {
        this.sql.exec(`UPDATE voice_calls SET ended_at = ? WHERE channel_id = ?`, now, channelId);
      }
      return undefined;
    }
    if (call && call.ended_at === null) return call.started_at;

    const goesOn = call?.ended_at != null && now - call.ended_at < PAUSE_MS;
    const startedAt = goesOn ? call.started_at : now;
    this.sql.exec(
      `INSERT OR REPLACE INTO voice_calls (channel_id, started_at, ended_at) VALUES (?, ?, NULL)`,
      channelId,
      startedAt,
    );
    return startedAt;
  }

  forget(channelId: string): void {
    this.sql.exec(`DELETE FROM voice_calls WHERE channel_id = ?`, channelId);
  }
}
