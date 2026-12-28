import { beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/durable/sql';
import {
  countInviteUse,
  createInvite,
  currentInvite,
  isInviteUsable,
  renewInvite,
  replaceGuessableInvites,
} from '../src/durable/invites';
import { INVITES, testSql } from './sqlite';

const GROUP = '01kabcdefghjkmnpqrstvwxyz0';
const NOW = 1_800_000_000_000;

describe('invites', () => {
  let sql: Sql;
  beforeEach(() => {
    sql = testSql(INVITES);
  });

  it('end with a long random part that says nothing about the group', () => {
    const codes = Array.from({ length: 50 }, () => createInvite(sql, GROUP, 'owner', NOW));
    expect(new Set(codes).size).toBe(50);
    for (const code of codes) {
      expect(code).toMatch(/^ECHO-01kabcdefghjkmnpqrstvwxyz0-[0-9A-HJKMNP-TV-Z]{16}$/);
      // Joining accepts at most 64 characters
      expect(code.length).toBeLessThanOrEqual(64);
    }
  });

  it('are accepted in any case and with spaces around, but not when wrong', () => {
    const code = createInvite(sql, GROUP, 'owner', NOW);
    expect(isInviteUsable(sql, ` ${code.toLowerCase()} `, NOW)).toBe(true);
    expect(isInviteUsable(sql, code.slice(0, -1), NOW)).toBe(false);
    expect(isInviteUsable(sql, `ECHO-${GROUP}`, NOW)).toBe(false);
  });

  it('stop working when they expire, are used up or are renewed', () => {
    const code = createInvite(sql, GROUP, 'owner', NOW);
    [...sql.exec(`UPDATE invites SET expires_at = ?`, NOW + 1000)];
    expect(isInviteUsable(sql, code, NOW)).toBe(true);
    expect(isInviteUsable(sql, code, NOW + 1000)).toBe(false);

    [...sql.exec(`UPDATE invites SET expires_at = NULL, max_uses = 1`)];
    countInviteUse(sql, code);
    expect(isInviteUsable(sql, code, NOW)).toBe(false);
    expect(currentInvite(sql, NOW)).toBeNull();

    const renewed = renewInvite(sql, GROUP, 'owner', NOW);
    expect(isInviteUsable(sql, code, NOW)).toBe(false);
    expect(currentInvite(sql, NOW)).toBe(renewed);
  });

  it('replaces the guessable codes of older versions once', () => {
    const guessable = `ECHO-${GROUP}-${GROUP.slice(0, 6).toUpperCase()}`;
    [...sql.exec(`INSERT INTO group_meta VALUES (?, 'G', ?, 'owner')`, GROUP, NOW)];
    [
      ...sql.exec(
        `INSERT INTO invites (code, secret_hash, created_by, created_at) VALUES (?, '', 'owner', ?)`,
        guessable,
        NOW,
      ),
    ];
    expect(replaceGuessableInvites(sql, NOW)).toBe(true);
    const code = currentInvite(sql, NOW);
    expect(code).not.toBe(guessable);
    expect(isInviteUsable(sql, guessable, NOW)).toBe(false);

    expect(replaceGuessableInvites(sql, NOW)).toBe(false);
    expect(currentInvite(sql, NOW)).toBe(code);
  });
});
