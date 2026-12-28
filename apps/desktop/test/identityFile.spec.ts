import { mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deriveUserId, generateKeyPair, type TransferredIdentity } from '@echo/shared';
import { IdentityFile, type KeyVault } from '../src/main/identityFile';

const newIdentity = (displayName = 'Deniz'): TransferredIdentity => {
  const keys = generateKeyPair();
  return {
    userId: deriveUserId(keys.publicKey),
    displayName,
    avatarColor: '#4f46e5',
    publicKeyHex: keys.publicKeyHex,
    privateKeyHex: keys.privateKeyHex,
    createdAt: 1,
  };
};

const flip = (data: Buffer, secret: number): Buffer => Buffer.from(data.map((b) => b ^ secret));

/** Stands in for the system's key store; another secret is another user account. */
const vault = (secret = 7, isAvailable = true): KeyVault => ({
  isAvailable: () => isAvailable,
  encrypt: (text) => flip(Buffer.from(text), secret),
  decrypt: (data) => flip(data, secret).toString(),
});

let folder: string;
let path: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'echo-identity-'));
  path = join(folder, 'echo-identity.json');
});
afterEach(() => rmSync(folder, { recursive: true }));

describe('IdentityFile', () => {
  it('stores an account and reads it back', () => {
    const identity = newIdentity();
    new IdentityFile(path, vault()).create(identity);
    expect(new IdentityFile(path, vault()).read()).toEqual({
      status: 'ready',
      identity,
      isProtected: true,
    });
    expect(readFileSync(path, 'utf8')).not.toContain(identity.privateKeyHex);
  });

  it('returns to the copy when the file was cut off, and keeps what was there', () => {
    const identity = newIdentity();
    const file = new IdentityFile(path, vault());
    file.create(identity);
    truncateSync(path, 40);
    expect(file.read()).toMatchObject({ status: 'ready', identity });
    expect(readdirSync(folder).some((name) => name.includes('.damaged-'))).toBe(true);
    // The file itself is whole again, not only this answer.
    rmSync(`${path}.bak`);
    expect(file.read()).toMatchObject({ status: 'ready', identity });
  });

  it('says that an account is damaged instead of pretending there is none', () => {
    const file = new IdentityFile(path, vault());
    expect(file.read()).toEqual({ status: 'missing' });
    writeFileSync(path, '{"userId":');
    expect(file.read()).toEqual({ status: 'damaged' });
    writeFileSync(path, '');
    expect(file.read()).toEqual({ status: 'damaged' });
  });

  it('notices a key that this computer cannot decrypt', () => {
    new IdentityFile(path, vault(7)).create(newIdentity());
    expect(new IdentityFile(path, vault(9)).read()).toEqual({ status: 'damaged' });
  });

  it('never overwrites an unreadable account', () => {
    writeFileSync(path, 'precious');
    new IdentityFile(path, vault()).create(newIdentity());
    const kept = readdirSync(folder).find((name) => name.includes('.damaged-'));
    expect(readFileSync(join(folder, kept!), 'utf8')).toBe('precious');
  });

  it('refuses to replace a working account', () => {
    const file = new IdentityFile(path, vault());
    const identity = newIdentity();
    file.create(identity);
    expect(() => file.create(newIdentity('Başkası'))).toThrow();
    expect(file.read()).toMatchObject({ identity });
  });

  it('refuses keys that do not belong together', () => {
    const file = new IdentityFile(path, vault());
    const stranger = { ...newIdentity(), privateKeyHex: newIdentity().privateKeyHex };
    expect(() => file.create(stranger)).toThrow();
    expect(file.read()).toEqual({ status: 'missing' });
  });

  it('works without a key store and says that the key is not protected', () => {
    const file = new IdentityFile(path, vault(7, false));
    file.create(newIdentity());
    expect(file.read()).toMatchObject({ status: 'ready', isProtected: false });
    // The same file is still readable once the system has a key store.
    expect(new IdentityFile(path, vault()).read()).toMatchObject({
      status: 'ready',
      isProtected: false,
    });
  });

  it('keeps the account when only the name changes', () => {
    const file = new IdentityFile(path, vault());
    const identity = newIdentity();
    file.create(identity);
    file.update({ displayName: 'Yeni' });
    expect(file.read()).toMatchObject({ identity: { ...identity, displayName: 'Yeni' } });
  });

  it('makes a copy for accounts created before there was one', () => {
    const identity = newIdentity();
    const file = new IdentityFile(path, vault());
    file.create(identity);
    rmSync(`${path}.bak`);
    file.read();
    truncateSync(path, 0);
    expect(file.read()).toMatchObject({ status: 'ready', identity });
  });
});
