import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deriveUserId,
  generateKeyPair,
  type DmMessage,
  type Message,
  type SealedBodyInput,
} from '@echo/shared';

vi.mock('../src/main/appIpc', () => ({ appIpc: { handle: () => undefined } }));

import { ConversationKeys } from '../src/main/conversationKeys';
import { Inbox } from '../src/renderer/src/services/inbox';
import {
  LOCKED_TEXT,
  openDirectMessages,
  openEdit,
  openMessages,
  openPreviews,
} from '../src/renderer/src/services/sealedMessages';
import { readMessageText } from '../src/renderer/src/services/messageText';

function person() {
  const { publicKeyHex, privateKeyHex } = generateKeyPair();
  const own = { userId: deriveUserId(publicKeyHex), publicKeyHex, privateKeyHex };
  return { own, keys: new ConversationKeys(() => own) };
}
const holder = ({ own }: ReturnType<typeof person>) => ({
  userId: own.userId,
  pubkey: own.publicKeyHex,
});
const use = ({ keys }: ReturnType<typeof person>): void =>
  vi.stubGlobal('window', { echoApi: { e2ee: { open: keys.open.bind(keys) } } });

let ada: ReturnType<typeof person>;
let bob: ReturnType<typeof person>;
/** Does what the server does with a new key: everybody gets the packet meant for them. */
async function giveKey(epoch: number, author: typeof ada, ...to: (typeof ada)[]) {
  const created = await author.keys.create({ groupId: 'g', epoch, holders: to.map(holder) });
  for (const receiver of to) {
    const { packet = '' } = created?.packets.find((p) => p.userId === receiver.own.userId) ?? {};
    const key = { keyId: created?.keyId ?? '', epoch, packet, fromPubkey: author.own.publicKeyHex };
    await receiver.keys.take({ groupId: 'g', keys: [key] });
  }
  return created?.keyId ?? '';
}
const placeOf = (author: typeof ada) =>
  ({ kind: 'group', groupId: 'g', channelId: 'c', authorId: author.own.userId }) as const;
async function written(author: typeof ada, body: SealedBodyInput): Promise<Message> {
  const content = (await author.keys.seal({ place: placeOf(author), body })) ?? '';
  return {
    id: 'm',
    channelId: 'c',
    authorId: author.own.userId,
    authorName: 'x',
    content,
    attachments: [],
    replyTo: null,
    replyToAuthorName: null,
    replyToContent: null,
    createdAt: 1,
    editedAt: null,
    deleted: false,
    reactions: {},
    threadId: null,
    threadCount: 0,
    threadLastReplyAt: null,
  };
}

beforeEach(() => {
  ada = person();
  bob = person();
});

describe('group messages', () => {
  it('are opened with text, quote and poll, while the votes stay', async () => {
    await giveKey(1, ada, ada, bob);
    use(bob);
    const poll = { question: 'Ne?', answers: ['A', 'B'] };
    const message = await written(ada, { text: 'gizli', quote: 'önceki', poll });
    const shell = { question: 'x', answers: ['1', '2'], isMultiple: false, endsAt: 9 };
    const votes = [['ada'], []];
    const plain = { ...message, id: 'p', content: 'düz' };
    const opened = await openMessages('g', [plain, { ...message, poll: { ...shell, votes } }]);
    expect(opened[0]).toEqual(plain);
    expect(opened[1]).toMatchObject({ content: 'gizli', replyToContent: 'önceki', isSealed: true });
    expect(opened[1]?.poll).toEqual({ ...shell, ...poll, votes });
  });

  it('wait for their key and never show the encrypted text', async () => {
    await giveKey(1, ada, ada);
    use(bob);
    const message = await written(ada, { text: 'gizli' });
    const [locked] = await openMessages('g', [message]);
    expect(locked).toEqual(message);
    expect(await readMessageText('c', message.content)).toBe(LOCKED_TEXT);
  });

  it('are written with the newest key, the old ones stay readable', async () => {
    const first = await giveKey(1, ada, ada, bob);
    const old = await written(ada, { text: 'eski' });
    const second = await giveKey(2, bob, ada, bob);
    const fresh = await written(ada, { text: 'yeni' });
    expect([old, fresh].map((m) => m.content.split(':')[2])).toEqual([first, second]);
    use(bob);
    expect((await openMessages('g', [old, fresh])).map((m) => m.content)).toEqual(['eski', 'yeni']);
  });

  it('count as encrypted only when they were decrypted here', async () => {
    use(bob);
    const forged = { ...(await written(ada, { text: '' })), content: 'düz', isSealed: true };
    expect((await openMessages('g', [forged]))[0]?.isSealed).toBeUndefined();
  });

  it('are not written with an old key when the newest one is held back', async () => {
    let highest = 0;
    const raise = (_: string, epoch: number) => (highest = Math.max(highest, epoch));
    const keys = new ConversationKeys(() => ada.own, { highest: () => highest, raise });
    const [old, fresh] = [1, 2].map((epoch) =>
      ada.keys.create({ groupId: 'g', epoch, holders: [holder(ada)] }),
    );
    const packetOf = async (created: typeof old) => {
      const { keyId = '', epoch = 0, packets = [] } = (await created) ?? {};
      return { keyId, epoch, packet: packets[0]?.packet ?? '', fromPubkey: ada.own.publicKeyHex };
    };
    const request = { place: placeOf(ada), body: { text: 'x' } };
    await keys.take({ groupId: 'g', keys: [await packetOf(old)] });
    expect(await keys.seal(request)).not.toBeNull();
    highest = 2;
    expect(await keys.seal(request)).toBeNull();
    await keys.take({ groupId: 'g', keys: [await packetOf(fresh)] });
    expect(await keys.seal(request)).not.toBeNull();
  });

  it('can be opened after an edit', async () => {
    await giveKey(1, ada, ada, bob);
    use(bob);
    const { content, authorId } = await written(ada, { text: 'düzeltildi' });
    expect(await openEdit('g', { channelId: 'c', authorId, content })).toBe('düzeltildi');
    expect(await openEdit('g', { channelId: 'c' })).toBeUndefined();
    expect(await openEdit('g', { channelId: 'c', content: 'düz' })).toBe('düz');
  });
});

it('keys are passed on by whoever has them, and broken packets are reported', async () => {
  const keyId = await giveKey(1, ada, ada);
  const request = { groupId: 'g', missing: [{ ...holder(bob), keyId, epoch: 1 }] };
  expect(await bob.keys.share(request)).toBeNull();
  const packet = (await ada.keys.share(request))?.packets[0]?.packet ?? '';
  const key = { keyId, epoch: 1, packet, fromPubkey: ada.own.publicKeyHex };
  const wrong = { ...key, fromPubkey: bob.own.publicKeyHex };
  expect(await bob.keys.take({ groupId: 'g', keys: [wrong] })).toEqual({
    broken: [keyId],
    hasNew: false,
  });
  expect(await bob.keys.take({ groupId: 'g', keys: [key] })).toEqual({ broken: [], hasNew: true });
  expect(await bob.keys.take({ groupId: 'g', keys: [key] })).toEqual({ broken: [], hasNew: false });
});

it('nobody can write in the name of somebody else', async () => {
  await giveKey(1, ada, ada, bob);
  expect(await bob.keys.seal({ place: placeOf(ada), body: { text: 'x' } })).toBeNull();
});

it('direct messages and their previews are opened on both sides', async () => {
  const place = { kind: 'dm', fromUserId: ada.own.userId, toUserId: bob.own.userId } as const;
  const content =
    (await ada.keys.seal({ place, body: { text: 'selam' }, peerPubkey: bob.own.publicKeyHex })) ??
    '';
  const message = { ...place, id: 'd', content, attachments: [] } as unknown as DmMessage;
  const thread = (peer: typeof ada) => ({
    peerId: peer.own.userId,
    peerName: 'x',
    peerColor: '#fff',
    lastMessageAt: 1,
    lastMessagePreview: content,
    unreadCount: 0,
  });
  for (const [reader, peer] of [
    [ada, bob],
    [bob, ada],
  ] as const) {
    use(reader);
    expect((await openDirectMessages([message]))[0]?.content).toBe('selam');
    expect((await openPreviews([thread(peer)]))[0]?.lastMessagePreview).toBe('selam');
  }
  use(person());
  expect((await openDirectMessages([message]))[0]?.content).not.toContain('e2ee');
});

it('events keep their order while one is being decrypted', async () => {
  const handled: string[] = [];
  const inbox = new Inbox<string>((event) => handled.push(event));
  const later = (event: string | null) => () =>
    new Promise<string | null>((r) => setTimeout(r, 10, event));
  inbox.push('1', null);
  inbox.push('2', later('2 opened'));
  inbox.push('dropped', later(null));
  inbox.push('broken', () => Promise.reject(new Error('x')));
  inbox.push('3', null);
  expect(handled).toEqual(['1']);
  await vi.waitFor(() => expect(handled).toEqual(['1', '2 opened', '3']));
  await Promise.resolve();
  inbox.push('4', null);
  expect(handled.at(-1)).toBe('4');
});

it('what follows the last event waits until that one is handled', async () => {
  const seen: string[] = [];
  const inbox = new Inbox<string>((event) => seen.push(event));
  inbox.push('mesaj', () => Promise.resolve('mesaj'));
  inbox.push('çıkarıldın', null);
  await new Promise<void>((resolve) =>
    inbox.afterwards(() => {
      seen.push('kapandı');
      resolve();
    }),
  );
  expect(seen).toEqual(['mesaj', 'çıkarıldın', 'kapandı']);
});
