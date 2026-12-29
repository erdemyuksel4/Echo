import { describe, expect, it } from 'vitest';
import { bytesToHex, deriveUserId, generateKeyPair, signMessage } from '../crypto/identity';
import {
  buildGroupPhotoPayload,
  GROUP_PHOTO_MAX_LENGTH,
  GroupPhotoSchema,
  isGroupPhotoAuthentic,
  type GroupPhoto,
} from '../groupPhoto';

const toHex = (key: Uint8Array | string): string =>
  typeof key === 'string' ? key : bytesToHex(key);
const owner = generateKeyPair();
const other = generateKeyPair();
const ownerId = deriveUserId(owner.publicKey);
const NOW = 1_800_000_000_000;

function sign(keys: typeof owner, change: Partial<GroupPhoto> = {}): GroupPhoto {
  const content = { groupId: 'g1', image: 'UklGRabcd', updatedAt: NOW, ...change };
  return {
    ...content,
    pubkey: toHex(keys.publicKey),
    sig: signMessage(buildGroupPhotoPayload(content), keys.privateKey),
  };
}

describe('group photo', () => {
  it('accepts what the owner signed, also a removal', () => {
    expect(isGroupPhotoAuthentic(sign(owner), 'G1', ownerId, NOW)).toBe(true);
    expect(isGroupPhotoAuthentic(sign(owner, { image: '' }), 'g1', ownerId, NOW)).toBe(true);
  });

  it('refuses a picture signed or changed by somebody else', () => {
    expect(isGroupPhotoAuthentic(sign(other), 'g1', ownerId, NOW)).toBe(false);
    const forgedKey = { ...sign(other), pubkey: toHex(owner.publicKey) };
    expect(isGroupPhotoAuthentic(forgedKey, 'g1', ownerId, NOW)).toBe(false);
    for (const change of [{ image: 'UklGRother' }, { updatedAt: NOW + 1 }]) {
      expect(isGroupPhotoAuthentic({ ...sign(owner), ...change }, 'g1', ownerId, NOW)).toBe(false);
    }
  });

  it('accepts what somebody else signed only when the server noted it', () => {
    const photo = sign(other);
    expect(isGroupPhotoAuthentic(photo, 'g1', ownerId, NOW, photo.sig)).toBe(true);
    expect(isGroupPhotoAuthentic(photo, 'g1', ownerId, NOW, sign(owner).sig)).toBe(false);
    const changed = { ...photo, image: 'UklGRother' };
    expect(isGroupPhotoAuthentic(changed, 'g1', ownerId, NOW, photo.sig)).toBe(false);
  });

  it('refuses another group and a date in the future', () => {
    expect(isGroupPhotoAuthentic(sign(owner), 'g2', ownerId, NOW)).toBe(false);
    const future = sign(owner, { updatedAt: NOW + 3_600_000 });
    expect(isGroupPhotoAuthentic(future, 'g1', ownerId, NOW)).toBe(false);
  });

  it('allows only a small WebP picture', () => {
    expect(GroupPhotoSchema.safeParse(sign(owner)).success).toBe(true);
    for (const image of [
      'iVBORw0KGgo=',
      'UklGR"onerror=',
      `UklGR${'A'.repeat(GROUP_PHOTO_MAX_LENGTH)}`,
    ]) {
      expect(GroupPhotoSchema.safeParse({ ...sign(owner), image }).success).toBe(false);
    }
  });
});
