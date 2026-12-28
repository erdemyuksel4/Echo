import { app, safeStorage } from 'electron';
import { join } from 'path';
import {
  buildAuthPayload,
  computeSharedSecretHex,
  decryptIdentity,
  deriveUserId,
  encryptIdentity,
  generateKeyPair,
  generateX25519KeyPair,
  signMessage,
  TransferredIdentitySchema,
  UserProfileSchema,
  type IdentityState,
  type OwnKeys,
  type SealedIdentity,
  type TransferredIdentity,
  type X25519KeyPair,
} from '@echo/shared';
import { IdentityFile } from './identityFile';

export type PublicIdentity = Omit<TransferredIdentity, 'privateKeyHex'>;

export interface Signed {
  sig: string;
  pubkey: string;
  userId: string;
}

function withoutKey(identity: TransferredIdentity): PublicIdentity {
  const { userId, displayName, avatarColor, publicKeyHex, createdAt } = identity;
  return { userId, displayName, avatarColor, publicKeyHex, createdAt };
}

/** Owns the account. The private key never leaves this process unencrypted. */
export class IdentityManager {
  private readonly file = new IdentityFile(join(app.getPath('userData'), 'echo-identity.json'), {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
  });
  private current: { identity: TransferredIdentity; isProtected: boolean } | null = null;
  /** Keys of the link this device waits on, until the other device has sent the account. */
  private linkKeys: X25519KeyPair | null = null;

  getState(): IdentityState {
    if (!this.current) {
      const reading = this.file.read();
      if (reading.status !== 'ready') return reading;
      this.current = reading;
    }
    const { identity, isProtected } = this.current;
    return { status: 'ready', identity: withoutKey(identity), isProtected };
  }

  create(displayName: string, avatarColor: string): PublicIdentity {
    const keys = generateKeyPair();
    const profile = UserProfileSchema.parse({
      userId: deriveUserId(keys.publicKey),
      displayName,
      avatarColor,
      createdAt: Date.now(),
    });
    return this.store({
      ...profile,
      publicKeyHex: keys.publicKeyHex,
      privateKeyHex: keys.privateKeyHex,
    });
  }

  rename(displayName: string): PublicIdentity | null {
    const name = displayName.trim();
    if (name.length < 2 || name.length > 32) return null;
    const identity = this.file.update({ displayName: name });
    if (!identity) return null;
    if (this.current) this.current = { ...this.current, identity };
    return withoutKey(identity);
  }

  /** Starts waiting for the account of another device; the answer is the key to encrypt it for. */
  startLink(): string {
    this.linkKeys = generateX25519KeyPair();
    return this.linkKeys.publicKeyHex;
  }

  async finishLink(sealed: SealedIdentity): Promise<PublicIdentity> {
    if (!this.linkKeys) throw new Error('No device link is open');
    const secret = computeSharedSecretHex(
      this.linkKeys.privateKeyHex,
      sealed.claimerTempPublicKeyHex,
    );
    const identity = TransferredIdentitySchema.parse(
      await decryptIdentity(sealed.encryptedPayload, secret),
    );
    const stored = this.store(identity);
    this.linkKeys = null;
    return stored;
  }

  /** The account, encrypted so that only the device behind this key can read it. */
  async sealFor(targetPublicKeyHex: string): Promise<SealedIdentity | null> {
    if (this.getState().status !== 'ready' || !this.current) return null;
    const keys = generateX25519KeyPair();
    const secret = computeSharedSecretHex(keys.privateKeyHex, targetPublicKeyHex);
    return {
      claimerTempPublicKeyHex: keys.publicKeyHex,
      encryptedPayload: await encryptIdentity(this.current.identity, secret),
    };
  }

  signAuth(targetId: string, timestamp: number): Signed | null {
    return this.sign(buildAuthPayload(targetId, timestamp));
  }

  sign(payload: string): Signed | null {
    if (this.getState().status !== 'ready' || !this.current) return null;
    const { privateKeyHex, publicKeyHex, userId } = this.current.identity;
    return { sig: signMessage(payload, privateKeyHex), pubkey: publicKeyHex, userId };
  }

  /** For encrypting messages, which happens in this process as well. */
  ownKeys(): OwnKeys | null {
    if (this.getState().status !== 'ready' || !this.current) return null;
    const { userId, publicKeyHex, privateKeyHex } = this.current.identity;
    return { userId, publicKeyHex, privateKeyHex };
  }

  private store(identity: TransferredIdentity): PublicIdentity {
    this.file.create(identity);
    this.current = null;
    const state = this.getState();
    if (state.status !== 'ready') throw new Error('The identity could not be saved');
    return state.identity;
  }
}
