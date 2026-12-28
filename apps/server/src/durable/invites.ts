import { sha256, bytesToHex } from '@echo/shared';
import { randomText } from './randomId';
import { firstRow, runOnce, type Sql } from './sql';

/** 16 characters of 5 bits: the group id in the code is not a secret, this part is. */
const SECRET_LENGTH = 16;

const USABLE = `revoked = 0 AND (expires_at IS NULL OR expires_at > ?)
  AND (max_uses IS NULL OR uses < max_uses)`;

export function createInvite(sql: Sql, groupId: string, createdBy: string, now: number): string {
  const code = `ECHO-${groupId.toLowerCase()}-${randomText(SECRET_LENGTH)}`;
  sql.exec(
    `INSERT INTO invites (code, secret_hash, created_by, created_at, uses) VALUES (?, ?, ?, ?, 0)`,
    code,
    bytesToHex(sha256(new TextEncoder().encode(code))),
    createdBy,
    now,
  );
  return code;
}

export function currentInvite(sql: Sql, now: number): string | null {
  const row = firstRow(
    sql.exec(`SELECT code FROM invites WHERE ${USABLE} ORDER BY created_at DESC LIMIT 1`, now),
  );
  return row ? String(row.code) : null;
}

/** Every earlier code stops working. */
export function renewInvite(sql: Sql, groupId: string, createdBy: string, now: number): string {
  sql.exec(`DELETE FROM invites`);
  return createInvite(sql, groupId, createdBy, now);
}

/** People paste codes with spaces around them or type them in another case. */
export function normalizeInviteCode(code: string): string {
  const [prefix = '', groupId = '', ...secret] = code.trim().split('-');
  return [prefix.toUpperCase(), groupId.toLowerCase(), secret.join('-').toUpperCase()].join('-');
}

export function isInviteUsable(sql: Sql, code: string, now: number): boolean {
  return (
    firstRow(
      sql.exec(
        `SELECT code FROM invites WHERE code = ? AND ${USABLE}`,
        normalizeInviteCode(code),
        now,
      ),
    ) !== null
  );
}

export function countInviteUse(sql: Sql, code: string): void {
  sql.exec(`UPDATE invites SET uses = uses + 1 WHERE code = ?`, normalizeInviteCode(code));
}

/**
 * Codes made before this change ended with characters of the clock, so anybody who knew the group
 * id could work them out. They are replaced once; members see the new code in the app.
 */
export function replaceGuessableInvites(sql: Sql, now: number): boolean {
  return runOnce(sql, 'random-invites', now, () => {
    const meta = firstRow(sql.exec(`SELECT id, owner_id FROM group_meta LIMIT 1`));
    if (meta) renewInvite(sql, String(meta.id), String(meta.owner_id), now);
  });
}
