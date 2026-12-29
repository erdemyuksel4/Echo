import { beforeAll, describe, expect, it } from 'vitest';
import { generateKeyPair, signMessage } from '@echo/shared';

// Runs only while a server is listening, because it needs real sockets that sleep and wake up.
const serverUrl = process.env.TEST_SERVER_URL || 'http://127.0.0.1:8787';
const isServerUp = await fetch(`${serverUrl}/api/health`).then(
  (res) => res.ok,
  () => false,
);
/** The server puts a group to sleep after about 10 quiet seconds. */
const SLEEP_MS = 14_000;

type Keys = ReturnType<typeof generateKeyPair>;
interface Event {
  t: string;
  d: Record<string, unknown>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(serverUrl + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
}

class TestClient {
  readonly events: Event[] = [];
  private constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', ({ data }) => {
      if (data !== 'pong') this.events.push(JSON.parse(String(data)) as Event);
    });
  }

  static async connect(
    groupId: string,
    userId: string,
    keys: Keys,
    extra: Record<string, unknown> = {},
  ): Promise<TestClient> {
    const client = new TestClient(
      new WebSocket(`${serverUrl.replace(/^http/, 'ws')}/ws/group/${groupId}`),
    );
    await new Promise((resolve) => client.ws.addEventListener('open', resolve));
    const ts = Date.now();
    const sig = signMessage(`echo-auth|${groupId}|${ts}`, keys.privateKey);
    client.send('auth', { userId, pubkey: keys.publicKeyHex, ts, sig, ...extra });
    await wait(500);
    expect(client.events[0]?.t).toBe('auth.ok');
    return client;
  }

  send(t: string, d: Record<string, unknown>): void {
    this.ws.send(JSON.stringify({ v: 1, t, d }));
  }

  /** Who is in the voice channel according to the last list the server sent. */
  participants(channelId: string): string[] | undefined {
    const list = this.events
      .filter((e) => e.t === 'voice.participants' && e.d.channelId === channelId)
      .at(-1)?.d.participants as { userId: string }[] | undefined;
    return list?.map((p) => p.userId);
  }
}

describe.runIf(isServerUp)('voice channel on a running server', () => {
  const owner = generateKeyPair();
  const member = generateKeyPair();
  let groupId = '';
  let ownerId = '';
  let memberId = '';
  let voice = '';

  beforeAll(async () => {
    let ts = Date.now();
    const group = await post<{ groupId: string; ownerId: string; inviteCode: string }>(
      '/api/groups',
      {
        name: 'Ses',
        displayName: 'Sahip',
        pubkey: owner.publicKeyHex,
        ts,
        sig: signMessage(`echo-create-group|Ses|${ts}`, owner.privateKey),
      },
    );
    ({ groupId, ownerId } = group);
    ts = Date.now();
    const joined = await post<{
      snapshot: {
        channels: { id: string; type: string }[];
        members: { userId: string }[];
      };
    }>('/api/groups/join', {
      inviteCode: group.inviteCode,
      displayName: 'Uye',
      pubkey: member.publicKeyHex,
      ts,
      sig: signMessage(`echo-join-group|${group.inviteCode}|${ts}`, member.privateKey),
    });
    voice = joined.snapshot.channels.find((c) => c.type === 'voice')?.id ?? '';
    memberId = joined.snapshot.members.find((m) => m.userId !== ownerId)?.userId ?? '';
  });

  it('forgets somebody who closed the app while the server slept', async () => {
    const watcher = await TestClient.connect(groupId, ownerId, owner);
    const first = await TestClient.connect(groupId, memberId, member);
    first.send('voice.join', { channelId: voice });
    await wait(500);
    expect(watcher.participants(voice)).toEqual([memberId]);

    await wait(SLEEP_MS);
    first.ws.close();
    await wait(800);
    expect(watcher.participants(voice)).toEqual([]);

    const again = await TestClient.connect(groupId, memberId, member);
    expect(again.participants(voice)).toEqual([]);
    watcher.ws.close();
    again.ws.close();
  }, 30_000);

  it('says who is still connecting until their first state without it', async () => {
    const watcher = await TestClient.connect(groupId, ownerId, owner);
    const client = await TestClient.connect(groupId, memberId, member);
    const state = { channelId: voice, muted: false, deafened: false, speaking: false };
    const last = (t: string) => watcher.events.filter((e) => e.t === t).at(-1)?.d;
    const listed = () =>
      (last('voice.participants')?.participants as { isConnecting?: boolean }[])[0]?.isConnecting;

    client.send('voice.join', { channelId: voice, isConnecting: true });
    await wait(400);
    expect(last('voice.user_joined')?.isConnecting).toBe(true);
    expect(listed()).toBe(true);

    // Muting while connecting does not count as being there.
    client.send('voice.state', { ...state, muted: true, isConnecting: true });
    await wait(300);
    expect(last('voice.state')?.isConnecting).toBe(true);

    client.send('voice.state', state);
    await wait(300);
    expect(last('voice.state')).toMatchObject({ userId: memberId });
    expect(last('voice.state')?.isConnecting).toBeUndefined();

    const late = await TestClient.connect(groupId, ownerId, owner, { deviceId: 'late' });
    const seen = late.events.filter((e) => e.t === 'voice.participants').at(-1)?.d.participants;
    expect(seen).toMatchObject([{ userId: memberId }]);
    expect((seen as { isConnecting?: boolean }[])[0]?.isConnecting).toBeFalsy();
    for (const c of [watcher, client, late]) c.ws.close();
    await wait(300);
  });

  it('tells nothing to a connection that has not proved who it is', async () => {
    const stranger = new WebSocket(`${serverUrl.replace(/^http/, 'ws')}/ws/group/${groupId}`);
    let heard = 0;
    stranger.addEventListener('message', () => heard++);
    await new Promise((resolve) => stranger.addEventListener('open', resolve));
    const client = await TestClient.connect(groupId, memberId, member);
    client.send('voice.join', { channelId: voice });
    await wait(400);
    expect(client.participants(voice)).toEqual([memberId]);
    expect(heard).toBe(0);
    client.ws.close();
    stranger.close();
    await wait(300);
  });

  it('drops the place of a connection the same device has replaced', async () => {
    const watcher = await TestClient.connect(groupId, ownerId, owner);
    const lost = await TestClient.connect(groupId, memberId, member, { deviceId: 'pc' });
    lost.send('voice.join', { channelId: voice });
    await wait(300);

    // Restarted after a power cut: the server still believes in the old connection.
    const restarted = await TestClient.connect(groupId, memberId, member, { deviceId: 'pc' });
    expect(restarted.participants(voice)).toEqual([]);
    expect(watcher.participants(voice)).toEqual([]);
    for (const client of [watcher, lost, restarted]) client.ws.close();
    await wait(300);
  });

  it('keeps the place while a connection is only renewed, and on another device', async () => {
    const watcher = await TestClient.connect(groupId, ownerId, owner);
    const old = await TestClient.connect(groupId, memberId, member, { deviceId: 'pc' });
    old.send('voice.join', { channelId: voice });
    await wait(300);

    const phone = await TestClient.connect(groupId, memberId, member, { deviceId: 'phone' });
    expect(phone.participants(voice)).toEqual([memberId]);
    phone.ws.close();

    const auth = { deviceId: 'pc', voiceChannelId: voice };
    const renewed = await TestClient.connect(groupId, memberId, member, auth);
    old.ws.close();
    await wait(500);
    expect(watcher.participants(voice)).toEqual([memberId]);
    expect(watcher.events.some((e) => e.t === 'voice.user_left')).toBe(false);

    // Whoever holds the place decides, even when the person is online elsewhere.
    const phoneAgain = await TestClient.connect(groupId, memberId, member, { deviceId: 'phone' });
    renewed.ws.close();
    await wait(500);
    expect(watcher.participants(voice)).toEqual([]);
    for (const client of [watcher, phoneAgain]) client.ws.close();
  });
});
