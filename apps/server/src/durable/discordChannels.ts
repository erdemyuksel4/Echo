// One-time cleanup of the channel list left behind by the removed Discord bridge.
// Nothing is deleted: channels the bridge created are only flagged as hidden.

interface SqlExecutor {
  exec(query: string, ...bindings: (string | number)[]): Iterable<unknown>;
}

const MIGRATION_NAME = 'hide-discord-channels';

/** The bridge did not exist before this moment, so older channels were made in Echo. */
export const DISCORD_BRIDGE_EPOCH = Date.UTC(2026, 9, 29, 11, 0, 0);

/** Channels this close to the group's creation are its default channels. */
const DEFAULT_CHANNEL_WINDOW_MS = 60_000;

/**
 * Hides channels created by the Discord sync and restores the default ordering of native
 * channels that the sync had linked to a Discord channel.
 *
 * A linked channel is native when it predates the bridge, is a default channel, or its
 * mapping has no message checkpoint (the sync stored '' for the channels it created).
 *
 * Must run inside a transaction. Returns the number of hidden channels.
 */
export function hideDiscordChannels(sql: SqlExecutor, now: number): number {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS data_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
  );
  const applied = [...sql.exec(`SELECT name FROM data_migrations WHERE name = ?`, MIGRATION_NAME)];
  if (applied.length > 0) return 0;

  const [meta] = [...sql.exec(`SELECT created_at FROM group_meta LIMIT 1`)] as {
    created_at: number;
  }[];
  const defaultsUntil = (meta?.created_at ?? 0) + DEFAULT_CHANNEL_WINDOW_MS;

  const hidden = [
    ...sql.exec(
      `UPDATE channels SET hidden = 1
       WHERE discord_channel_id IS NOT NULL
         AND created_at >= ?
         AND created_at > ?
         AND id NOT IN (SELECT echo_channel_id FROM discord_channel_mappings WHERE last_discord_msg_id IS NULL)
       RETURNING id`,
      DISCORD_BRIDGE_EPOCH,
      defaultsUntil,
    ),
  ];

  sql.exec(
    `UPDATE channels
     SET position = CASE WHEN created_at > ? THEN 99 WHEN type = 'voice' THEN 1 ELSE 0 END
     WHERE discord_channel_id IS NOT NULL AND hidden = 0`,
    defaultsUntil,
  );

  sql.exec(`INSERT INTO data_migrations (name, applied_at) VALUES (?, ?)`, MIGRATION_NAME, now);
  return hidden.length;
}
