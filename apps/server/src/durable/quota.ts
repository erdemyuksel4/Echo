import { firstRow, type Sql } from './sql';

/** A limit over a longer time, stored because the object forgets its memory while it sleeps. */
export function takeFromQuota(
  sql: Sql,
  name: string,
  limit: number,
  windowMs: number,
  now: number,
): boolean {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS quotas (name TEXT PRIMARY KEY, started_at INTEGER NOT NULL, used INTEGER NOT NULL)`,
  );
  const row = firstRow(sql.exec(`SELECT started_at, used FROM quotas WHERE name = ?`, name));
  if (!row || now - Number(row.started_at) >= windowMs) {
    sql.exec(`INSERT OR REPLACE INTO quotas (name, started_at, used) VALUES (?, ?, 1)`, name, now);
    return true;
  }
  if (Number(row.used) >= limit) return false;
  sql.exec(`UPDATE quotas SET used = used + 1 WHERE name = ?`, name);
  return true;
}
