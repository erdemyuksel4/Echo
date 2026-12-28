import { beforeEach, describe, expect, it } from 'vitest';
import { DeviceLinks, LINK_LIFETIME_MS } from '../src/durable/deviceLinks';
import { testSql, USER } from './sqlite';

const NOW = 1_800_000_000_000;
const encryptedPayload = { iv: 'iv', cipherText: 'secret' };

describe('device links', () => {
  let links: DeviceLinks;
  const start = (address = 'new-device') =>
    links.init({ tempPublicKeyHex: 'b'.repeat(64), deviceInfo: 'Laptop' }, address, NOW).body as {
      sessionId: string;
      linkCode: string;
    };
  const claim = (linkCode: string, address = 'old-device', now = NOW) =>
    links.claim({ linkCode, claimerDisplayName: 'Ada', claimerDeviceInfo: 'PC' }, address, now);
  const approve = (sessionId: string) =>
    links.approve({ sessionId, claimerTempPublicKeyHex: 'a'.repeat(64), encryptedPayload }, NOW);

  beforeEach(() => {
    links = new DeviceLinks(testSql(USER));
  });

  it('moves the account when the code is claimed and approved', () => {
    const { sessionId, linkCode } = start();
    expect(linkCode).toMatch(/^\d{3}-\d{3}$/);
    expect(claim(linkCode).status).toBe(200);
    expect(links.status(sessionId, NOW).body).toMatchObject({ status: 'claimed' });
    expect(links.status(sessionId, NOW).body.encryptedPayload).toBeUndefined();
    expect(approve(sessionId).status).toBe(200);
    expect(links.status(sessionId, NOW).body).toMatchObject({
      status: 'approved',
      encryptedPayload,
    });
  });

  it('accepts a code once, and approval only after it was claimed', () => {
    const { sessionId, linkCode } = start();
    expect(approve(sessionId).status).toBe(404);
    expect(claim(linkCode).status).toBe(200);
    expect(claim(linkCode, 'attacker').status).toBe(404);
    expect(approve(sessionId).status).toBe(200);
    expect(approve(sessionId).status).toBe(404);
    links.reject(sessionId);
    expect(links.status(sessionId, NOW).body.status).toBe('approved');
  });

  it('gives the account away only for a moment after it was picked up', () => {
    const { sessionId, linkCode } = start();
    claim(linkCode);
    approve(sessionId);
    links.status(sessionId, NOW);
    expect(links.status(sessionId, NOW + 29_000).body.encryptedPayload).toEqual(encryptedPayload);
    expect(links.status(sessionId, NOW + 30_000).body).toMatchObject({ status: 'expired' });
    expect(links.status(sessionId, NOW + 30_000).body.encryptedPayload).toBeUndefined();
    links.removeExpired(NOW + 30_000);
    expect(links.status(sessionId, NOW + 30_000).status).toBe(404);
  });

  it('stops somebody who tries codes, without stopping the others', () => {
    const { linkCode } = start();
    const wrong = linkCode === '100-000' ? '100-001' : '100-000';
    for (let i = 0; i < 10; i++) expect(claim(wrong, 'attacker').status).toBe(404);
    expect(claim(linkCode, 'attacker').status).toBe(429);
    expect(claim(linkCode).status).toBe(200);
    const later = NOW + LINK_LIFETIME_MS;
    expect(claim(wrong, 'attacker', later).status).toBe(404);
  });

  it('refuses an expired code', () => {
    const { linkCode } = start();
    expect(claim(linkCode, 'old-device', NOW + LINK_LIFETIME_MS).status).toBe(404);
  });
});
