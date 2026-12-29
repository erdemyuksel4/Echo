import { beforeAll, describe, expect, it } from 'vitest';
import { deriveUserId, generateKeyPair, signMessage } from '@echo/shared';
import { version } from '../package.json';

// Runs only while a server is listening, because it needs the real objects and their storage.
const serverUrl = process.env.TEST_SERVER_URL || 'http://127.0.0.1:8787';
const isServerUp = await fetch(`${serverUrl}/api/health`).then(
  (res) => res.ok,
  () => false,
);
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Event {
  t: string;
  id?: string;
  d: Record<string, unknown>;
}

class Person {
  readonly keys = generateKeyPair();
  readonly userId = deriveUserId(this.keys.publicKeyHex);
  constructor(readonly name: string) {}

  sign(text: string): string {
    return signMessage(text, this.keys.privateKey);
  }

  request(method: string, path: string, target: string): Promise<Response> {
    const ts = Date.now();
    return fetch(serverUrl + path, {
      method,
      headers: {
        'X-Echo-User-Id': this.userId,
        'X-Echo-Pubkey': this.keys.publicKeyHex,
        'X-Echo-Ts': String(ts),
        'X-Echo-Sig': this.sign(`echo-auth|${target}|${ts}`),
      },
    });
  }

  async createGroup(): Promise<{ groupId: string; inviteCode: string }> {
    const ts = Date.now();
    const res = await fetch(`${serverUrl}/api/groups`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Kapı',
        displayName: this.name,
        pubkey: this.keys.publicKeyHex,
        ts,
        sig: this.sign(`echo-create-group|Kapı|${ts}`),
      }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as { groupId: string; inviteCode: string };
  }

  join(inviteCode: string): Promise<Response> {
    const ts = Date.now();
    return fetch(`${serverUrl}/api/groups/join`, {
      method: 'POST',
      body: JSON.stringify({
        inviteCode,
        displayName: this.name,
        pubkey: this.keys.publicKeyHex,
        ts,
        sig: this.sign(`echo-join-group|${inviteCode}|${ts}`),
      }),
    });
  }

  async deleteGroup(groupId: string): Promise<number> {
    const ts = Date.now();
    const sig = this.sign(`echo-delete-group|${groupId}|${ts}`);
    const res = await fetch(`${serverUrl}/api/groups/${groupId}`, {
      method: 'DELETE',
      body: JSON.stringify({ sig, pubkey: this.keys.publicKeyHex, ts }),
    });
    return res.status;
  }

  async openGroup(groupId: string): Promise<Connection> {
    const connection = await Connection.open(`/ws/group/${groupId}`);
    const ts = Date.now();
    connection.send('auth', {
      userId: this.userId,
      pubkey: this.keys.publicKeyHex,
      ts,
      sig: this.sign(`echo-auth|${groupId}|${ts}`),
      // Older apps are not allowed to write.
      appVersion: version,
    });
    await wait(400);
    return connection;
  }

  openUser(): Promise<Connection> {
    const ts = Date.now();
    const query = new URLSearchParams({
      userId: this.userId,
      pubkey: this.keys.publicKeyHex,
      ts: String(ts),
      sig: this.sign(`echo-auth|user|${ts}`),
      displayName: this.name,
      color: '#112233',
      appVersion: version,
    });
    return Connection.open(`/ws/user?${query}`);
  }
}

class Connection {
  readonly events: Event[] = [];
  closedWith: number | null = null;
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', ({ data }) => this.events.push(JSON.parse(String(data))));
    ws.addEventListener('close', ({ code }) => (this.closedWith = code));
  }
  static async open(path: string): Promise<Connection> {
    const connection = new Connection(new WebSocket(serverUrl.replace(/^http/, 'ws') + path));
    await new Promise((resolve) => connection.ws.addEventListener('open', resolve));
    return connection;
  }
  send(t: string, d: unknown, id?: string): void {
    this.ws.send(JSON.stringify({ v: 1, t, id, d }));
  }
  of(t: string): Event[] {
    return this.events.filter((e) => e.t === t);
  }
  channel(type: string): string {
    const { channels } = this.of('snapshot')[0]!.d as { channels: { id: string; type: string }[] };
    return channels.find((c) => c.type === type)!.id;
  }
  close(): void {
    this.ws.close();
  }
}

describe.runIf(isServerUp)('a running server', () => {
  const owner = new Person('Sahip');
  const member = new Person('Uye');
  const outsider = new Person('Yabanci');
  let groupId = '';
  let inviteCode = '';

  beforeAll(async () => {
    ({ groupId, inviteCode } = await owner.createGroup());
    expect((await member.join(inviteCode)).status).toBe(200);
  });

  it('welcomes a member once and takes only the real invite code', async () => {
    const watcher = await owner.openGroup(groupId);
    expect((await member.join(inviteCode)).status).toBe(200);
    expect((await outsider.join(`ECHO-${groupId}-${groupId.slice(0, 6)}`)).status).toBe(400);
    await wait(300);
    expect(watcher.of('member.joined')).toHaveLength(0);
    expect(watcher.of('msg.new')).toHaveLength(0);
    watcher.close();
  });

  it('recognises a message that is sent twice and says which one failed', async () => {
    const [a, b] = [await owner.openGroup(groupId), await member.openGroup(groupId)];
    const channelId = a.channel('text');
    a.send('msg.send', { channelId, content: 'bir kez' }, 'try-1');
    await wait(300);
    a.send('msg.send', { channelId, content: 'bir kez' }, 'try-1');
    a.send('msg.send', { channelId, content: 'x'.repeat(4001) }, 'try-2');
    a.send('msg.send', { channelId, content: 'x', threadId: 'missing' }, 'try-3');
    await wait(300);
    expect(b.of('msg.new')).toHaveLength(1);
    const copies = a.of('msg.new');
    expect(copies.map((e) => e.id)).toEqual(['try-1', 'try-1']);
    expect(copies[0]!.d.id).toBe(copies[1]!.d.id);
    expect(a.of('error').map((e) => [e.id, e.d.code])).toEqual([
      ['try-2', 'INVALID_PAYLOAD'],
      ['try-3', 'MESSAGE_NOT_FOUND'],
    ]);
    a.close();
    b.close();
  });

  it('forgets what a deleted message said', async () => {
    const a = await owner.openGroup(groupId);
    const channelId = a.channel('text');
    a.send('msg.send', { channelId, content: 'silinecek' }, 'del');
    await wait(300);
    const messageId = a.of('msg.new')[0]!.d.id;
    a.send('msg.delete', { channelId, messageId });
    a.send('history.fetch', { channelId });
    await wait(300);
    expect(a.of('msg.deleted')).toHaveLength(1);
    expect(JSON.stringify(a.of('history.data'))).not.toContain('silinecek');
    a.send('null', null);
    a.close();
  });

  it('connects calls only between people in the same voice channel', async () => {
    const [a, b] = [await owner.openGroup(groupId), await member.openGroup(groupId)];
    const channelId = a.channel('voice');
    const call = { channelId, signal: { type: 'offer', sdp: 'v=0' } };
    a.send('voice.join', { channelId });
    await wait(300);
    b.send('voice.signal', { ...call, targetUserId: owner.userId });
    b.send('music.action', { action: 'stop', channelId });
    await wait(300);
    expect(a.of('voice.signal')).toHaveLength(0);
    expect(b.of('error').map((e) => e.d.code)).toEqual(['FORBIDDEN']);

    b.send('voice.join', { channelId });
    b.send('voice.signal', { ...call, targetUserId: owner.userId });
    await wait(300);
    expect(a.of('voice.signal')).toHaveLength(1);
    a.close();
    b.close();
    await wait(300);
  });

  it('lets only people in the voice channel watch a screen, and only a shared one', async () => {
    const [a, b] = [await owner.openGroup(groupId), await member.openGroup(groupId)];
    const channelId = a.channel('voice');
    const watch = { channelId, targetUserId: owner.userId, signal: { type: 'watch-request' } };
    a.send('voice.join', { channelId });
    b.send('share.signal', watch);
    await wait(300);
    expect(a.of('share.signal')).toHaveLength(0);

    a.send('share.start', { channelId });
    await wait(300);
    b.send('share.signal', watch);
    await wait(300);
    expect(a.of('share.signal')).toHaveLength(0);

    b.send('voice.join', { channelId });
    b.send('share.signal', watch);
    await wait(300);
    expect(a.of('share.signal')).toHaveLength(1);

    b.send('voice.leave', { channelId });
    b.send('share.signal', watch);
    await wait(300);
    expect(a.of('share.signal')).toHaveLength(1);

    a.close();
    await wait(400);
    expect(b.of('share.stopped')).toHaveLength(1);
    b.close();
  });

  it('empties a voice channel that is deleted', async () => {
    const [a, b] = [await owner.openGroup(groupId), await member.openGroup(groupId)];
    a.send('channel.create', { name: 'Gecici', type: 'voice' });
    await wait(300);
    const channelId = a.of('channel.created')[0]!.d.id as string;
    b.send('voice.join', { channelId });
    await wait(300);
    a.send('channel.delete', { channelId });
    await wait(300);
    expect(b.of('voice.user_left')).toHaveLength(1);
    expect(b.of('channel.deleted')).toHaveLength(1);
    a.close();
    b.close();
  });

  it('delivers direct messages to every device, but not from strangers', async () => {
    const [phone, desktop, other, stranger] = [
      await owner.openUser(),
      await owner.openUser(),
      await member.openUser(),
      await outsider.openUser(),
    ];
    stranger.send('dm.send', { toUserId: owner.userId, content: 'reklam' }, 's1');
    phone.send('dm.send', { toUserId: member.userId, content: 'selam', peerName: 'Uye' }, 'd1');
    await wait(500);
    expect(stranger.of('error').map((e) => [e.id, e.d.code])).toEqual([['s1', 'DM_NOT_ALLOWED']]);
    expect(stranger.of('dm.new')).toHaveLength(0);
    for (const c of [phone, desktop, other]) {
      expect(c.of('dm.new').map((e) => e.d.content)).toEqual(['selam']);
    }

    phone.send('dm.send', { toUserId: member.userId, content: 'selam' }, 'd1');
    await wait(400);
    expect(other.of('dm.new')).toHaveLength(1);

    phone.send('dm.read_mark', { peerId: member.userId, lastReadId: 'x' });
    await wait(300);
    expect(desktop.of('dm.read')).toHaveLength(1);
    for (const c of [phone, desktop, other, stranger]) c.close();
  });

  it('lets the owner renew the code and remove somebody for good', async () => {
    const renewPath = `/api/groups/${groupId}/invite/renew`;
    expect((await member.request('POST', renewPath, `invite-renew:${groupId}`)).status).toBe(403);
    const renewed = await owner.request('POST', renewPath, `invite-renew:${groupId}`);
    const { inviteCode: second } = (await renewed.json()) as { inviteCode: string };
    expect(second).not.toBe(inviteCode);

    const [a, b] = [await owner.openGroup(groupId), await member.openGroup(groupId)];
    const path = `/api/groups/${groupId}/members/${member.userId}`;
    const target = `member-remove:${groupId}:${member.userId}`;
    expect((await member.request('DELETE', path, target)).status).toBe(403);
    expect((await owner.request('DELETE', path, target)).status).toBe(200);
    await wait(400);
    expect(b.of('group.deleted')[0]?.d).toEqual({ groupId, reason: 'removed' });
    expect(b.closedWith).toBe(4003);
    expect(a.of('member.left')).toHaveLength(1);
    const third = a.of('invite.created')[0]?.d.inviteCode;
    expect(third).not.toBe(second);
    expect((await member.join(second)).status).toBe(400);

    const groups = await member.request('GET', `/api/users/${member.userId}/groups`, 'user-groups');
    expect(await groups.json()).toEqual([]);
    a.close();
  });

  it('tells clients of a missing or deleted group to stop trying', async () => {
    const missing = await owner.openGroup('01kaaaaaaaaaaaaaaaaaaaaaaa');
    expect(missing.closedWith).toBe(4003);

    const { groupId: doomed } = await owner.createGroup();
    expect(await owner.deleteGroup(doomed)).toBe(200);
    expect((await owner.openGroup(doomed)).closedWith).toBe(4003);
    expect(await owner.deleteGroup(doomed)).toBe(404);
  });
});
