import { describe, it, expect } from 'vitest';
import {
  MusicPlaybackStateSchema,
  type MusicPlaybackState,
  type MusicTrack,
  type VoiceParticipant,
} from '@echo/shared';
import {
  addToQueue,
  loadMusicStates,
  pickMusicHost,
  routeVoiceSignal,
  saveMusicState,
} from '../src/durable/musicBot';

const signal = { type: 'offer' as const, sdp: 'v=0' };
const base = { channelId: 'voice-1', signal };

describe('routeVoiceSignal', () => {
  it('sends a listener signal to the host and names the bot', () => {
    expect(routeVoiceSignal('listener', { ...base, targetUserId: 'bot-music' }, 'host')).toEqual({
      toUserId: 'host',
      signal: { ...base, fromUserId: 'listener', targetBotId: 'bot-music' },
    });
  });

  it('drops bot signals when nobody plays music or the host calls itself', () => {
    const payload = { ...base, targetUserId: 'bot-music' };
    expect(routeVoiceSignal('listener', payload, undefined)).toBeNull();
    expect(routeVoiceSignal('host', payload, 'host')).toBeNull();
  });

  it('lets only the host speak as a bot', () => {
    const payload = { ...base, targetUserId: 'listener', asBotId: 'bot-music' };
    expect(routeVoiceSignal('host', payload, 'host')?.signal.fromUserId).toBe('bot-music');
    expect(routeVoiceSignal('stranger', payload, 'host')).toBeNull();
    expect(routeVoiceSignal('host', { ...payload, asBotId: 'victim' }, 'host')).toBeNull();
  });

  it('relays ordinary signals under the real sender', () => {
    expect(routeVoiceSignal('a', { ...base, targetUserId: 'b' }, undefined)).toEqual({
      toUserId: 'b',
      signal: { ...base, fromUserId: 'a' },
    });
  });
});

describe('addToQueue', () => {
  const songs = (prefix: string, count: number): MusicTrack[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `${prefix}${i}`,
      title: 'Song',
      author: '',
      duration: '1:00',
      durationSeconds: 60,
      thumbnailUrl: '',
      addedByUserId: 'u',
      addedByName: 'U',
      url: '',
    }));
  const who = { userId: 'me', displayName: 'Me' };
  const idle = (): MusicPlaybackState => MusicPlaybackStateSchema.parse({ channelId: 'v' });

  it('starts a playlist when nothing plays', () => {
    const state = idle();
    expect(addToQueue(state, songs('a', 100), who, 5)).toBe(true);
    expect(state).toMatchObject({ status: 'playing', hostUserId: 'me', lastUpdatedTimestamp: 5 });
    expect(state.currentTrack?.id).toBe('a0');
    expect(state.queue).toHaveLength(99);
  });

  it('adds behind the others, or before them to play at once', () => {
    const state = idle();
    addToQueue(state, songs('a', 2), who, 1);
    addToQueue(state, songs('b', 2), { userId: 'other', displayName: 'O' }, 2);
    expect(state.queue.map((t) => t.id)).toEqual(['a1', 'b0', 'b1']);
    expect(state.hostUserId).toBe('me');
    addToQueue(state, songs('c', 2), who, 3, true);
    expect(state.currentTrack?.id).toBe('c0');
    expect(state.queue.map((t) => t.id)).toEqual(['c1', 'a1', 'b0', 'b1']);
  });

  it('never makes the queue longer than allowed', () => {
    const state = idle();
    addToQueue(state, songs('a', 60), who, 1);
    expect(addToQueue(state, songs('b', 100), who, 2)).toBe(true);
    expect(state.queue).toHaveLength(100);
    expect(addToQueue(state, songs('c', 1), who, 3)).toBe(false);
    expect(addToQueue(state, songs('d', 100), who, 4, true)).toBe(true);
    expect(state.queue).toHaveLength(100);
    expect(state.currentTrack?.id).toBe('d0');
  });
});

describe('pickMusicHost', () => {
  const room = new Map([['host', {} as VoiceParticipant]]);
  it('keeps a host that is still in the room', () => {
    expect(pickMusicHost('host', 'other', room)).toBe('host');
  });
  it('moves to the requester when the host is gone', () => {
    expect(pickMusicHost('left', 'other', room)).toBe('other');
    expect(pickMusicHost(undefined, 'other', undefined)).toBe('other');
  });
});

describe('music state storage', () => {
  function fakeSql() {
    const rows = new Map<string, string>();
    return {
      rows,
      exec(query: string, ...bindings: (string | number)[]) {
        if (query.startsWith('DELETE')) rows.delete(String(bindings[0]));
        else if (query.startsWith('INSERT')) rows.set(String(bindings[0]), String(bindings[1]));
        else return [...rows.values()].map((state) => ({ state }));
        return [];
      },
    };
  }
  const state: MusicPlaybackState = {
    channelId: 'voice-1',
    status: 'playing',
    positionSeconds: 3,
    lastUpdatedTimestamp: 1,
    currentTrack: null,
    queue: [],
    loopMode: 'off',
    hostUserId: 'host',
    hostDisplayName: 'Host',
  };

  it('restores the playback and forgets it once stopped', () => {
    const sql = fakeSql();
    saveMusicState(sql, state);
    expect(loadMusicStates(sql).get('voice-1')?.hostUserId).toBe('host');
    saveMusicState(sql, { ...state, status: 'stopped' });
    expect(loadMusicStates(sql).size).toBe(0);
  });

  it('skips a damaged row', () => {
    const sql = fakeSql();
    sql.rows.set('x', '{broken');
    expect(loadMusicStates(sql).size).toBe(0);
  });
});
