import type {
  DeviceLinkApproveRequest,
  DeviceLinkClaimRequest,
  DeviceLinkInitRequest,
} from '@echo/shared';
import { EventLimiter } from './groupPhoto';
import { randomBelow, randomText } from './randomId';
import { firstRow, type Sql } from './sql';

export const LINK_LIFETIME_MS = 5 * 60_000;
/** The new device may lose the answer on the way, so it can ask again for a moment. */
const PICKUP_GRACE_MS = 30_000;
const MAX_WRONG_CODES = 10;
const MAX_NEW_SESSIONS = 20;

type Result = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Result => ({ status, body: { error } });

/** Sessions that move an account to a new device. Only one instance of the object uses this. */
export class DeviceLinks {
  private readonly wrongCodes = new EventLimiter(MAX_WRONG_CODES, LINK_LIFETIME_MS);
  private readonly newSessions = new EventLimiter(MAX_NEW_SESSIONS, LINK_LIFETIME_MS);

  constructor(private readonly sql: Sql) {}

  init(request: DeviceLinkInitRequest, address: string, now: number): Result {
    if (!this.newSessions.allows(address, now)) {
      return fail(429, 'Çok fazla deneme yapıldı, birkaç dakika sonra tekrar deneyin');
    }
    this.removeExpired(now);
    const sessionId = randomText(26);
    const code = this.unusedCode();
    const expiresAt = now + LINK_LIFETIME_MS;
    this.sql.exec(
      `INSERT INTO device_links (session_id, link_code, temp_public_key, target_device, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
      sessionId,
      code,
      request.tempPublicKeyHex,
      request.deviceInfo || 'Yeni Cihaz',
      now,
      expiresAt,
    );
    const linkCode = `${code.slice(0, 3)}-${code.slice(3)}`;
    return { status: 200, body: { sessionId, linkCode, expiresAt } };
  }

  claim(request: DeviceLinkClaimRequest, address: string, now: number): Result {
    if (this.wrongCodes.isBlocked(address, now)) {
      return fail(429, 'Çok fazla yanlış kod girildi, birkaç dakika sonra tekrar deneyin');
    }
    const row = firstRow(
      this.sql.exec(
        `UPDATE device_links SET status = 'claimed', claimer_name = ?, claimer_device = ?
         WHERE link_code = ? AND status = 'pending' AND expires_at > ?
         RETURNING session_id, temp_public_key, target_device, expires_at`,
        request.claimerDisplayName,
        request.claimerDeviceInfo || 'Echo Masaüstü',
        request.linkCode.replace(/[^0-9]/g, ''),
        now,
      ),
    );
    if (!row) {
      this.wrongCodes.allows(address, now);
      return fail(404, 'Geçersiz, kullanılmış veya süresi dolmuş kod');
    }
    return {
      status: 200,
      body: {
        sessionId: row.session_id,
        targetTempPublicKeyHex: row.temp_public_key,
        targetDeviceInfo: row.target_device,
        expiresAt: row.expires_at,
      },
    };
  }

  approve(request: DeviceLinkApproveRequest, now: number): Result {
    const row = firstRow(
      this.sql.exec(
        `UPDATE device_links SET status = 'approved', claimer_pubkey = ?, encrypted_payload = ?, iv = ?
         WHERE session_id = ? AND status = 'claimed' AND expires_at > ? RETURNING session_id`,
        request.claimerTempPublicKeyHex,
        request.encryptedPayload.cipherText,
        request.encryptedPayload.iv,
        request.sessionId,
        now,
      ),
    );
    return row
      ? { status: 200, body: { success: true } }
      : fail(404, 'Oturum bulunamadı veya süresi doldu');
  }

  reject(sessionId: string): Result {
    this.sql.exec(
      `UPDATE device_links SET status = 'rejected'
       WHERE session_id = ? AND status IN ('pending', 'claimed')`,
      sessionId,
    );
    return { status: 200, body: { success: true } };
  }

  status(sessionId: string, now: number): Result {
    const row = firstRow(
      this.sql.exec(`SELECT * FROM device_links WHERE session_id = ?`, sessionId),
    );
    if (!row) return fail(404, 'Oturum bulunamadı');

    const expiresAt = Number(row.expires_at);
    const isExpired = expiresAt <= now;
    const isReady = !isExpired && row.status === 'approved';
    if (isReady && expiresAt > now + PICKUP_GRACE_MS) {
      this.sql.exec(
        `UPDATE device_links SET expires_at = ? WHERE session_id = ?`,
        now + PICKUP_GRACE_MS,
        sessionId,
      );
    }
    return {
      status: 200,
      body: {
        sessionId: row.session_id,
        status: isExpired ? 'expired' : row.status,
        expiresAt,
        targetDeviceInfo: row.target_device,
        claimerDisplayName: row.claimer_name ?? undefined,
        claimerDeviceInfo: row.claimer_device ?? undefined,
        claimerTempPublicKeyHex: isReady ? row.claimer_pubkey : undefined,
        encryptedPayload: isReady ? { iv: row.iv, cipherText: row.encrypted_payload } : undefined,
      },
    };
  }

  removeExpired(now: number): void {
    this.sql.exec(`DELETE FROM device_links WHERE expires_at <= ?`, now);
  }

  private unusedCode(): string {
    let code = '';
    do {
      code = String(100_000 + randomBelow(900_000));
    } while (
      firstRow(this.sql.exec(`SELECT session_id FROM device_links WHERE link_code = ?`, code))
    );
    return code;
  }
}
