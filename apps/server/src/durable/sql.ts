export type SqlValue = string | number | null;

/** The part of a Durable Object's SQLite that the stores need, so tests can use `node:sqlite`. */
export interface Sql {
  exec(query: string, ...bindings: SqlValue[]): Iterable<Record<string, unknown>>;
}

export function firstRow(rows: Iterable<Record<string, unknown>>): Record<string, unknown> | null {
  for (const row of rows) return row;
  return null;
}

/** Runs a data change once in the life of an object. Call it inside a transaction. */
export function runOnce(sql: Sql, name: string, now: number, change: () => void): boolean {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS data_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
  );
  if (firstRow(sql.exec(`SELECT name FROM data_migrations WHERE name = ?`, name))) return false;
  change();
  sql.exec(`INSERT INTO data_migrations (name, applied_at) VALUES (?, ?)`, name, now);
  return true;
}
