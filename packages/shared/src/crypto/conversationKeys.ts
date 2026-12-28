import { edwardsToMontgomeryPriv, edwardsToMontgomeryPub, x25519 } from '@noble/curves/ed25519';
import { hkdf } from '@noble/hashes/hkdf';
import {
  SealedBodySchema,
  type GroupKeyPacket,
  type KeyHolder,
  type SealedBody,
  type SealedBodyInput,
  type SealedPlace,
} from '../schemas/sealed';
import { SEALED_PREFIX, parseSealed } from '../sealedFormat';
import { bytesToHex, deriveUserId, hexToBytes, sha256 } from './identity';

/** Somebody's own keys: the Ed25519 pair their account consists of. */
export interface OwnKeys {
  userId: string;
  publicKeyHex: string;
  privateKeyHex: string;
}

export interface GroupKey {
  keyId: string;
  epoch: number;
  key: Uint8Array;
}

const IV_LENGTH = 12;
const text = new TextEncoder();
/** The parts are ids without a bar in them, so different parts never give the same text. */
const label = (...parts: (string | number)[]): Uint8Array => text.encode(parts.join('|'));

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export const fromBase64 = (base64: string): Uint8Array =>
  Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

const importKey = (key: Uint8Array, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, [usage]);

/** AES-256-GCM with a random IV in front. `bound` is not secret, but must be the same to open. */
async function encrypt(key: Uint8Array, data: Uint8Array, bound: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bound as BufferSource },
    await importKey(key, 'encrypt'),
    data as BufferSource,
  );
  const sealed = new Uint8Array(IV_LENGTH + encrypted.byteLength);
  sealed.set(iv);
  sealed.set(new Uint8Array(encrypted), IV_LENGTH);
  return sealed;
}

async function decrypt(
  key: Uint8Array,
  sealed: Uint8Array,
  bound: Uint8Array,
): Promise<Uint8Array> {
  const opened = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: sealed.slice(0, IV_LENGTH) as BufferSource,
      additionalData: bound as BufferSource,
    },
    await importKey(key, 'decrypt'),
    sealed.slice(IV_LENGTH) as BufferSource,
  );
  return new Uint8Array(opened);
}

/**
 * A key only these two people can compute. `purpose` keeps the keys for different uses apart.
 * A made-up public key is refused, because a user id is the hash of its public key.
 */
function pairKey(own: OwnKeys, peer: KeyHolder, purpose: Uint8Array): Uint8Array {
  if (deriveUserId(peer.pubkey) !== peer.userId) throw new Error('This key is not theirs');
  const secret = x25519.getSharedSecret(
    edwardsToMontgomeryPriv(hexToBytes(own.privateKeyHex)),
    edwardsToMontgomeryPub(hexToBytes(peer.pubkey)),
  );
  return hkdf(sha256, secret, undefined, purpose, 32);
}

// ── Group keys ──────────────────────────────────────────────────────────────

/** The id is made from the key, so nobody can pass on another key under the same id. */
const keyIdOf = (key: Uint8Array): string =>
  bytesToHex(sha256(new Uint8Array([...label('echo-group-key-id', ''), ...key]))).slice(0, 32);

export function createGroupKey(epoch: number): GroupKey {
  const key = crypto.getRandomValues(new Uint8Array(32));
  return { keyId: keyIdOf(key), epoch, key };
}

const packetPurpose = (groupId: string, epoch: number, from: string, to: string): Uint8Array =>
  label('echo-group-key', groupId.toLowerCase(), epoch, from, to);

export async function packGroupKey(
  own: OwnKeys,
  groupId: string,
  { key, epoch }: GroupKey,
  receiver: KeyHolder,
): Promise<string> {
  const purpose = packetPurpose(groupId, epoch, own.userId, receiver.userId);
  return toBase64(await encrypt(pairKey(own, receiver, purpose), key, purpose));
}

/** Null for a packet that is damaged, not meant for us, or holds another key than it says. */
export async function unpackGroupKey(
  own: OwnKeys,
  groupId: string,
  { keyId, epoch, fromPubkey, packet }: GroupKeyPacket,
): Promise<GroupKey | null> {
  try {
    const sender = { userId: deriveUserId(fromPubkey), pubkey: fromPubkey };
    const purpose = packetPurpose(groupId, epoch, sender.userId, own.userId);
    const key = await decrypt(pairKey(own, sender, purpose), fromBase64(packet), purpose);
    return key.length === 32 && keyIdOf(key) === keyId ? { keyId, epoch, key } : null;
  } catch {
    return null;
  }
}

// ── Messages ────────────────────────────────────────────────────────────────

const boundTo = (place: SealedPlace, key: string): Uint8Array =>
  place.kind === 'group'
    ? label('echo-message', place.groupId.toLowerCase(), place.channelId, place.authorId, key)
    : label('echo-dm', place.fromUserId, place.toUserId, key);

async function sealBody(
  key: Uint8Array,
  keyName: string,
  place: SealedPlace,
  body: SealedBodyInput,
): Promise<string> {
  const data = text.encode(JSON.stringify(SealedBodySchema.parse(body)));
  const sealed = await encrypt(key, data, boundTo(place, keyName));
  return `${SEALED_PREFIX}${keyName}:${toBase64(sealed)}`;
}

async function openBody(
  key: Uint8Array,
  keyName: string,
  place: SealedPlace,
  data: string,
): Promise<SealedBody | null> {
  try {
    const opened = await decrypt(key, fromBase64(data), boundTo(place, keyName));
    return SealedBodySchema.parse(JSON.parse(new TextDecoder().decode(opened)));
  } catch {
    return null;
  }
}

type GroupPlace = Extract<SealedPlace, { kind: 'group' }>;
type DmPlace = Extract<SealedPlace, { kind: 'dm' }>;

export const sealForGroup = (
  { key, keyId }: GroupKey,
  place: GroupPlace,
  body: SealedBodyInput,
): Promise<string> => sealBody(key, keyId, place, body);

export async function openFromGroup(
  keyOf: (keyId: string) => GroupKey | undefined,
  place: GroupPlace,
  content: string,
): Promise<SealedBody | null> {
  const sealed = parseSealed(content);
  const known = sealed && keyOf(sealed.key);
  return known ? openBody(known.key, known.keyId, place, sealed.data) : null;
}

const dmPurpose = (a: string, b: string): Uint8Array => label('echo-dm-key', ...[a, b].sort());

/** Both public keys travel with the message, so either side can open it without asking anybody. */
export async function sealForPerson(
  own: OwnKeys,
  peer: KeyHolder,
  body: SealedBodyInput,
): Promise<string> {
  const place = { kind: 'dm', fromUserId: own.userId, toUserId: peer.userId } as const;
  const key = pairKey(own, peer, dmPurpose(own.userId, peer.userId));
  const keyName = `${own.publicKeyHex}-${peer.pubkey}`.toLowerCase();
  return sealBody(key, keyName, place, body);
}

/** Who wrote an encrypted direct message to whom, as the message itself says. */
export function sealedDmPlace(content: string): DmPlace | null {
  const [from, to] = parseSealed(content)?.key.split('-') ?? [];
  if (!from || !to) return null;
  return { kind: 'dm', fromUserId: deriveUserId(from), toUserId: deriveUserId(to) };
}

export async function openFromPerson(
  own: OwnKeys,
  place: DmPlace,
  content: string,
): Promise<SealedBody | null> {
  const sealed = parseSealed(content);
  const written = sealedDmPlace(content);
  if (!sealed || !written) return null;
  if (written.fromUserId !== place.fromUserId || written.toUserId !== place.toUserId) return null;
  const isFromUs = place.fromUserId === own.userId;
  if (!isFromUs && place.toUserId !== own.userId) return null;

  const [from = '', to = ''] = sealed.key.split('-');
  const peer = isFromUs
    ? { userId: place.toUserId, pubkey: to }
    : { userId: place.fromUserId, pubkey: from };
  try {
    const key = pairKey(own, peer, dmPurpose(own.userId, peer.userId));
    return await openBody(key, sealed.key, place, sealed.data);
  } catch {
    return null;
  }
}

// ── Files ───────────────────────────────────────────────────────────────────

const FILE = label('echo-file', '');

/** Every file has its own key, which travels inside the encrypted message. */
export async function sealFile(data: Uint8Array): Promise<{ sealed: Uint8Array; key: string }> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  return { sealed: await encrypt(key, data, FILE), key: bytesToHex(key) };
}

export const openFile = (sealed: Uint8Array, key: string): Promise<Uint8Array> =>
  decrypt(hexToBytes(key), sealed, FILE);

const FILE_KEY = /^(.*)#key=([0-9a-f]{64})$/;

/** A browser never sends what follows `#`, so the key cannot reach the server by accident. */
export const withFileKey = (url: string, key: string): string => `${url}#key=${key}`;

export function splitFileKey(url: string): { url: string; key: string | null } {
  // Pictures inside a message are long addresses, so most are not searched.
  const [, address, key] = url.startsWith('/') ? (FILE_KEY.exec(url) ?? []) : [];
  return address !== undefined && key ? { url: address, key } : { url, key: null };
}
