import {
  CreateKeyRequestSchema,
  OpenRequestSchema,
  SealRequestSchema,
  ShareKeysRequestSchema,
  TakeKeysRequestSchema,
  createGroupKey,
  openFromGroup,
  openFromPerson,
  packGroupKey,
  sealForGroup,
  sealForPerson,
  unpackGroupKey,
  type ClientKeysPublishPayload,
  type ClientKeysSharePayload,
  type CreateKeyRequest,
  type GroupKey,
  type KeyHolder,
  type OpenRequest,
  type OwnKeys,
  type SealRequest,
  type SealedBody,
  type ShareKeysRequest,
  type TakeKeysRequest,
} from '@echo/shared';
import path from 'node:path';
import { app } from 'electron';
import { appIpc } from './appIpc';
import { KeyEpochs } from './keyEpochs';

/**
 * Encrypts and decrypts messages. The keys stay in this process and in memory: they arrive
 * encrypted for our account with every connection.
 */
export class ConversationKeys {
  private readonly keys = new Map<string, Map<string, GroupKey>>();

  constructor(
    private readonly ownKeys: () => OwnKeys | null,
    private readonly epochs?: Pick<KeyEpochs, 'highest' | 'raise'>,
  ) {}

  /** `broken` are packets nobody can use, `hasNew` says that more messages can be read now. */
  async take({
    groupId,
    keys: packets,
  }: TakeKeysRequest): Promise<{ broken: string[]; hasNew: boolean }> {
    const own = this.ownKeys();
    if (!own) return { broken: [], hasNew: false };
    const known = this.of(own, groupId);
    const fresh = packets.filter((p) => !known.has(p.keyId));
    const opened = await Promise.all(fresh.map((p) => unpackGroupKey(own, groupId, p)));
    for (const key of opened) {
      if (!key) continue;
      known.set(key.keyId, key);
      this.epochs?.raise(nameOf(own, groupId), key.epoch);
    }
    return {
      broken: fresh.filter((_, i) => !opened[i]).map((p) => p.keyId),
      hasNew: opened.some(Boolean),
    };
  }

  /** A new key for these people. It counts once the server sends it back, as somebody may be first. */
  async create({
    groupId,
    epoch,
    holders,
  }: CreateKeyRequest): Promise<ClientKeysPublishPayload | null> {
    const own = this.ownKeys();
    if (!own) return null;
    const key = createGroupKey(epoch);
    const packets = await packFor(own, groupId, holders, () => key);
    return { epoch, keyId: key.keyId, packets };
  }

  async share({ groupId, missing }: ShareKeysRequest): Promise<ClientKeysSharePayload | null> {
    const own = this.ownKeys();
    if (!own) return null;
    const known = this.of(own, groupId);
    const packets = await packFor(own, groupId, missing, ({ keyId }) => known.get(keyId));
    return packets.length > 0 ? { packets } : null;
  }

  /** Null in place of every message that cannot be read. */
  open(requests: OpenRequest): Promise<(SealedBody | null)[]> {
    const own = this.ownKeys();
    return Promise.all(
      requests.map(({ place, content }) => {
        if (!own) return null;
        if (place.kind === 'dm') return openFromPerson(own, place, content);
        const known = this.of(own, place.groupId);
        return openFromGroup((keyId) => known.get(keyId), place, content);
      }),
    );
  }

  /** Null without a key to encrypt with; the message must not be sent then. */
  async seal({ place, body, peerPubkey }: SealRequest): Promise<string | null> {
    const own = this.ownKeys();
    if (!own) return null;
    if (place.kind === 'dm') {
      if (place.fromUserId !== own.userId || !peerPubkey) return null;
      return sealForPerson(own, { userId: place.toUserId, pubkey: peerPubkey }, body);
    }
    const [newest] = [...this.of(own, place.groupId).values()].sort((a, b) => b.epoch - a.epoch);
    if (newest && newest.epoch < (this.epochs?.highest(nameOf(own, place.groupId)) ?? 0))
      return null;
    return newest && place.authorId === own.userId ? sealForGroup(newest, place, body) : null;
  }

  private of(own: OwnKeys, groupId: string): Map<string, GroupKey> {
    const name = nameOf(own, groupId);
    const known = this.keys.get(name) ?? new Map<string, GroupKey>();
    this.keys.set(name, known);
    return known;
  }
}

const nameOf = (own: OwnKeys, groupId: string): string => `${own.userId}|${groupId.toLowerCase()}`;

/** Leaves out whoever has a public key that is not theirs. */
async function packFor<Receiver extends KeyHolder>(
  own: OwnKeys,
  groupId: string,
  receivers: Receiver[],
  keyFor: (receiver: Receiver) => GroupKey | undefined,
): Promise<{ keyId: string; userId: string; packet: string }[]> {
  const packets = [];
  for (const receiver of receivers) {
    const key = keyFor(receiver);
    if (!key) continue;
    try {
      const packet = await packGroupKey(own, groupId, key, receiver);
      packets.push({ keyId: key.keyId, userId: receiver.userId, packet });
    } catch (err) {
      console.warn(`[Echo Keys] No key for ${receiver.userId}:`, err);
    }
  }
  return packets;
}

export function registerConversationKeysIpc(ownKeys: () => OwnKeys | null): void {
  const epochs = new KeyEpochs(() => path.join(app.getPath('userData'), 'key-epochs.json'));
  const keys = new ConversationKeys(ownKeys, epochs);
  appIpc.handle('e2ee:takeKeys', (_, input: unknown) =>
    keys.take(TakeKeysRequestSchema.parse(input)),
  );
  appIpc.handle('e2ee:createKey', (_, input: unknown) =>
    keys.create(CreateKeyRequestSchema.parse(input)),
  );
  appIpc.handle('e2ee:shareKeys', (_, input: unknown) =>
    keys.share(ShareKeysRequestSchema.parse(input)),
  );
  appIpc.handle('e2ee:open', (_, input: unknown) => keys.open(OpenRequestSchema.parse(input)));
  appIpc.handle('e2ee:seal', (_, input: unknown) => keys.seal(SealRequestSchema.parse(input)));
}
