// One-time removal of the Discord messages that older versions copied into a group.

interface SqlExecutor {
  exec(query: string, ...bindings: (string | number)[]): Iterable<unknown>;
}

const MIGRATION_NAME = 'purge-discord-messages';
const DISCORD_IDS = `SELECT id FROM messages WHERE external_source = 'discord'`;

/**
 * Deletes every message imported from Discord together with its reactions.
 * Messages written in Echo are never deleted: quotes of a Discord message are cleared and
 * thread replies under a Discord message move back to the channel.
 *
 * Must run inside a transaction. Returns the number of deleted messages.
 */
export function purgeDiscordMessages(sql: SqlExecutor, now: number): number {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS data_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
  );
  const applied = [...sql.exec(`SELECT name FROM data_migrations WHERE name = ?`, MIGRATION_NAME)];
  if (applied.length > 0) return 0;

  const [row] = [
    ...sql.exec(`SELECT COUNT(*) AS total FROM messages WHERE external_source = 'discord'`),
  ] as { total: number }[];
  const total = row?.total ?? 0;

  if (total > 0) {
    sql.exec(`DELETE FROM reactions WHERE message_id IN (${DISCORD_IDS})`);
    sql.exec(
      `UPDATE messages SET reply_to = NULL, reply_to_author_name = NULL, reply_to_content = NULL
       WHERE reply_to IN (${DISCORD_IDS})`,
    );
    sql.exec(`UPDATE messages SET thread_id = NULL WHERE thread_id IN (${DISCORD_IDS})`);
    sql.exec(`DELETE FROM messages WHERE external_source = 'discord'`);
  }

  sql.exec(`INSERT INTO data_migrations (name, applied_at) VALUES (?, ?)`, MIGRATION_NAME, now);
  return total;
}
