import { describe, expect, it } from 'vitest';
import { deriveUserId, generateKeyPair, signMessage } from '../crypto/identity';
import {
  buildProfilePayload,
  hashProfileFile,
  isProfileAuthentic,
  isProfileFileAuthentic,
  peopleToRemember,
  ProfileSchema,
  ProfileSignalSchema,
  type Profile,
  type ProfileContent,
} from '../profile';

const NOW = 1_800_000_000_000;
const keys = generateKeyPair();
const file = new Uint8Array([1, 2, 3]);

function sign(change: Partial<ProfileContent> = {}): Profile {
  const content: ProfileContent = {
    userId: deriveUserId(keys.publicKeyHex),
    name: 'Ada',
    about: 'Merhaba',
    avatar: { type: 'image/gif', size: file.length, hash: hashProfileFile(file) },
    background: null,
    updatedAt: NOW,
    ...change,
  };
  return {
    ...content,
    pubkey: keys.publicKeyHex,
    sig: signMessage(buildProfilePayload(content), keys.privateKeyHex),
  };
}

describe('profile', () => {
  it('accepts what its owner signed', () => {
    const profile = sign();
    expect(ProfileSchema.safeParse(profile).success).toBe(true);
    expect(isProfileAuthentic(profile, NOW)).toBe(true);
  });

  it('rejects every change made by somebody else', () => {
    const profile = sign();
    const other = generateKeyPair();
    const changes: Partial<Profile>[] = [
      { name: 'Eda' },
      { about: '' },
      { avatar: null },
      { background: profile.avatar },
      { updatedAt: NOW + 1 },
      { userId: deriveUserId(other.publicKeyHex) },
      { pubkey: other.publicKeyHex },
    ];
    for (const change of changes) {
      expect(isProfileAuthentic({ ...profile, ...change }, NOW)).toBe(false);
    }
  });

  it('rejects a date in the future, which could never be replaced', () => {
    expect(isProfileAuthentic(sign({ updatedAt: NOW + 3_600_000 }), NOW)).toBe(false);
  });

  it('compares files with the signed hash', () => {
    const avatar = sign().avatar!;
    expect(isProfileFileAuthentic(avatar, file)).toBe(true);
    expect(isProfileFileAuthentic(avatar, new Uint8Array([1, 2, 4]))).toBe(false);
    expect(isProfileFileAuthentic(avatar, new Uint8Array([1, 2, 3, 4]))).toBe(false);
  });

  it('limits text and file sizes', () => {
    expect(ProfileSchema.safeParse(sign({ about: 'a'.repeat(201) })).success).toBe(false);
    const large = { type: 'image/gif' as const, size: 5 * 1024 * 1024, hash: 'a'.repeat(64) };
    const tooLarge = { ...large, size: large.size + 1 };
    for (const kind of ['avatar', 'background'] as const) {
      expect(ProfileSchema.safeParse(sign({ [kind]: large })).success).toBe(true);
      expect(ProfileSchema.safeParse(sign({ [kind]: tooLarge })).success).toBe(false);
    }
    const svg = { ...large, size: 10, type: 'image/svg+xml' };
    expect(ProfileSchema.safeParse({ ...sign(), avatar: svg }).success).toBe(false);
  });

  it('remembers group members and friends only', () => {
    const groups = { g1: ['me', 'ada'], g2: ['bora'] };
    expect([...peopleToRemember('me', groups, ['cem'])]).toEqual(['me', 'ada', 'bora', 'cem']);
    expect(peopleToRemember('me', { g2: ['bora'] }, []).has('ada')).toBe(false);
  });

  it('reads only known signals', () => {
    const have = { type: 'profile-have', known: { u1: 5 }, isReply: false };
    expect(ProfileSignalSchema.safeParse(have).success).toBe(true);
    expect(ProfileSignalSchema.safeParse({ ...have, known: { u1: -1 } }).success).toBe(false);
    expect(ProfileSignalSchema.safeParse({ type: 'request-file', offerId: 'x' }).success).toBe(
      false,
    );
  });
});
