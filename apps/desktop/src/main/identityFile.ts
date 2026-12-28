import { existsSync, readFileSync } from 'fs';
import {
  deriveUserId,
  signMessage,
  TransferredIdentitySchema,
  verifySignature,
  type TransferredIdentity,
} from '@echo/shared';
import { setAside, writeFileSafely } from './safeFile';

/** Encrypts with the operating system's key store. Both throw when it cannot be used. */
export interface KeyVault {
  isAvailable(): boolean;
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

export type IdentityReading =
  | { status: 'missing' }
  /** There is a file, but the account in it cannot be used. */
  | { status: 'damaged' }
  | { status: 'ready'; identity: TransferredIdentity; isProtected: boolean };

const PRIVATE_KEY = /^[0-9a-f]{64}$/i;

function openKey(stored: string, vault: KeyVault): { key: string; isProtected: boolean } | null {
  try {
    if (vault.isAvailable()) {
      const key = vault.decrypt(Buffer.from(stored, 'hex'));
      if (PRIVATE_KEY.test(key)) return { key, isProtected: true };
    }
  } catch {
    // Written without a key store, or by another computer or user account.
  }
  const plain = Buffer.from(stored, 'base64').toString('utf8');
  return PRIVATE_KEY.test(plain) ? { key: plain, isProtected: false } : null;
}

/** The keys really belong together and to the account, so what they sign is accepted. */
export function isUsableIdentity(identity: TransferredIdentity): boolean {
  try {
    if (!PRIVATE_KEY.test(identity.privateKeyHex)) return false;
    if (deriveUserId(identity.publicKeyHex) !== identity.userId) return false;
    const proof = signMessage('echo-key-check', identity.privateKeyHex);
    return verifySignature('echo-key-check', proof, identity.publicKeyHex);
  } catch {
    return false;
  }
}

/** The account on disk. A copy is kept beside it, and an unreadable file is never overwritten. */
export class IdentityFile {
  constructor(
    private readonly path: string,
    private readonly vault: KeyVault,
  ) {}

  private get backupPath(): string {
    return `${this.path}.bak`;
  }

  read(): IdentityReading {
    const main = this.readFrom(this.path);
    if (main.status === 'ready') {
      if (!existsSync(this.backupPath)) this.writeTo(this.backupPath, main.identity);
      return main;
    }
    const backup = this.readFrom(this.backupPath);
    if (backup.status === 'ready') {
      setAside(this.path, 'damaged');
      this.writeTo(this.path, backup.identity);
      return backup;
    }
    const isAnythingThere = main.status === 'damaged' || backup.status === 'damaged';
    return { status: isAnythingThere ? 'damaged' : 'missing' };
  }

  /** Stores a new account. Files that could not be read are kept under another name. */
  create(identity: TransferredIdentity): void {
    if (!isUsableIdentity(identity)) throw new Error('Identity is not valid');
    if (this.read().status === 'ready') throw new Error('An identity already exists');
    setAside(this.path, 'damaged');
    setAside(this.backupPath, 'damaged');
    this.writeTo(this.path, identity);
    this.writeTo(this.backupPath, identity);
  }

  update(change: Pick<TransferredIdentity, 'displayName'>): TransferredIdentity | null {
    const current = this.read();
    if (current.status !== 'ready') return null;
    const identity = { ...current.identity, ...change };
    this.writeTo(this.path, identity);
    this.writeTo(this.backupPath, identity);
    return identity;
  }

  private readFrom(path: string): IdentityReading {
    if (!existsSync(path)) return { status: 'missing' };
    try {
      const stored = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
      const opened = openKey(String(stored.encryptedPrivateKeyHex), this.vault);
      if (!opened) return { status: 'damaged' };
      const identity = TransferredIdentitySchema.parse({ ...stored, privateKeyHex: opened.key });
      if (!isUsableIdentity(identity)) return { status: 'damaged' };
      return { status: 'ready', identity, isProtected: opened.isProtected };
    } catch {
      return { status: 'damaged' };
    }
  }

  private writeTo(path: string, identity: TransferredIdentity): void {
    const { privateKeyHex, ...profile } = identity;
    writeFileSafely(
      path,
      JSON.stringify({ ...profile, encryptedPrivateKeyHex: this.sealKey(privateKeyHex) }, null, 2),
    );
  }

  private sealKey(key: string): string {
    try {
      if (this.vault.isAvailable()) return this.vault.encrypt(key).toString('hex');
    } catch {
      // Falls through: some Linux desktops have no working key store.
    }
    return Buffer.from(key).toString('base64');
  }
}
