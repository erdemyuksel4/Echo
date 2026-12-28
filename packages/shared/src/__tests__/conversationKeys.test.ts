import { describe, expect, it } from 'vitest';
import {
  createGroupKey,
  openFile,
  openFromGroup,
  openFromPerson,
  packGroupKey,
  sealFile,
  sealForGroup,
  sealForPerson,
  sealedDmPlace,
  splitFileKey,
  unpackGroupKey,
  withFileKey,
  type OwnKeys,
} from '../crypto/conversationKeys';
import { deriveUserId, generateKeyPair } from '../crypto/identity';
import { ClientMsgSendPayloadSchema } from '../schemas/protocol';
import { isContentLengthValid, isSealed } from '../sealedFormat';

function person(): OwnKeys & { pubkey: string } {
  const { publicKeyHex, privateKeyHex } = generateKeyPair();
  const userId = deriveUserId(publicKeyHex);
  return { userId, publicKeyHex, privateKeyHex, pubkey: publicKeyHex };
}
const holder = ({ userId, pubkey }: { userId: string; pubkey: string }) => ({ userId, pubkey });

const ada = person();
const bob = person();
const eve = person();
const group = createGroupKey(1);
const place = { kind: 'group', groupId: 'G1', channelId: 'c1', authorId: ada.userId } as const;
const keyOf = (id: string) => (id === group.keyId ? group : undefined);

/** Changes one character of the encrypted part. */
const damaged = (content: string): string => {
  const at = content.length - 10;
  return content.slice(0, at) + (content[at] === 'A' ? 'B' : 'A') + content.slice(at + 1);
};

describe('group keys', () => {
  const packed = async () => ({
    keyId: group.keyId,
    epoch: 1,
    fromPubkey: ada.pubkey,
    packet: await packGroupKey(ada, 'G1', group, holder(bob)),
  });

  it('reach the member they were packed for, and nobody else', async () => {
    const packet = await packed();
    expect(await unpackGroupKey(bob, 'g1', packet)).toEqual(group);
    expect(await unpackGroupKey(eve, 'G1', packet)).toBeNull();
  });

  it('are refused when the server changes anything about them', async () => {
    const packet = await packed();
    expect(await unpackGroupKey(bob, 'G2', packet)).toBeNull();
    expect(await unpackGroupKey(bob, 'G1', { ...packet, epoch: 2 })).toBeNull();
    expect(await unpackGroupKey(bob, 'G1', { ...packet, fromPubkey: eve.pubkey })).toBeNull();
    expect(
      await unpackGroupKey(bob, 'G1', { ...packet, keyId: createGroupKey(1).keyId }),
    ).toBeNull();
  });

  it('are never packed for a public key that is not that person', async () => {
    await expect(
      packGroupKey(ada, 'G1', group, { userId: bob.userId, pubkey: eve.pubkey }),
    ).rejects.toThrow();
  });
});

describe('group messages', () => {
  it('can be read with the key', async () => {
    const poll = { question: 'Ne yapalım?', answers: ['Oyun', 'Film'] };
    const content = await sealForGroup(group, place, { text: 'gizli çay ☕', poll, quote: 'a' });
    expect(content).not.toContain('gizli');
    expect(isSealed(content)).toBe(true);
    const opened = await openFromGroup(keyOf, place, content);
    expect(opened).toEqual({ text: 'gizli çay ☕', attachments: [], poll, quote: 'a' });
  });

  it('cannot be read without it, damaged, moved or under another name', async () => {
    const content = await sealForGroup(group, place, { text: 'gizli' });
    expect(await openFromGroup(() => undefined, place, content)).toBeNull();
    expect(await openFromGroup(() => createGroupKey(1), place, content)).toBeNull();
    expect(await openFromGroup(keyOf, place, damaged(content))).toBeNull();
    expect(await openFromGroup(keyOf, { ...place, channelId: 'c2' }, content)).toBeNull();
    expect(await openFromGroup(keyOf, { ...place, authorId: eve.userId }, content)).toBeNull();
  });

  it('differ each time, also for the same text', async () => {
    const seal = () => sealForGroup(group, place, { text: 'aynı' });
    expect(await seal()).not.toBe(await seal());
  });
});

describe('direct messages', () => {
  const dm = { kind: 'dm', fromUserId: ada.userId, toUserId: bob.userId } as const;

  it('can be read by both people and nobody else', async () => {
    const content = await sealForPerson(ada, holder(bob), { text: 'selam' });
    expect(sealedDmPlace(content)).toEqual(dm);
    expect((await openFromPerson(bob, dm, content))?.text).toBe('selam');
    expect((await openFromPerson(ada, dm, content))?.text).toBe('selam');
    expect(await openFromPerson(eve, dm, content)).toBeNull();
  });

  it('cannot be passed off as written by somebody else', async () => {
    const content = await sealForPerson(ada, holder(bob), { text: 'selam' });
    const turned = { kind: 'dm', fromUserId: bob.userId, toUserId: ada.userId } as const;
    expect(await openFromPerson(bob, turned, content)).toBeNull();
    const swapped = content.replace(`${ada.pubkey}-${bob.pubkey}`, `${bob.pubkey}-${ada.pubkey}`);
    expect(await openFromPerson(bob, turned, swapped)).toBeNull();
    const fromEve = await sealForPerson(eve, holder(bob), { text: 'ben Ada' });
    expect(await openFromPerson(bob, dm, fromEve)).toBeNull();
  });
});

describe('files', () => {
  it('open with their own key only', async () => {
    const data = crypto.getRandomValues(new Uint8Array(50_000));
    const { sealed, key } = await sealFile(data);
    expect(await openFile(sealed, key)).toEqual(data);
    await expect(openFile(sealed, 'ab'.repeat(32))).rejects.toThrow();
  });

  it('keep the key in the part of the address that is never sent', () => {
    const key = 'ab'.repeat(32);
    const address = withFileKey('/api/groups/g/attachments/1', key);
    expect(new URL(address, 'https://x.y').pathname).toBe('/api/groups/g/attachments/1');
    expect(splitFileKey(address)).toEqual({ url: '/api/groups/g/attachments/1', key });
    expect(splitFileKey('/a#b')).toEqual({ url: '/a#b', key: null });
  });
});

describe('length', () => {
  it('allows more only for something really encrypted', async () => {
    const long = await sealForGroup(group, place, { text: 'ş'.repeat(4000) });
    expect(long.length).toBeGreaterThan(4000);
    expect(isContentLengthValid(long)).toBe(true);
    expect(ClientMsgSendPayloadSchema.safeParse({ channelId: 'c', content: long }).success).toBe(
      true,
    );
    for (const content of ['a'.repeat(4001), `e2ee:v2:${'a'.repeat(5000)}`, `${long} x`]) {
      expect(ClientMsgSendPayloadSchema.safeParse({ channelId: 'c', content }).success).toBe(false);
    }
  });
});
