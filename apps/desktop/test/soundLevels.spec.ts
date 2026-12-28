import { expect, it } from 'vitest';
import { readSoundLevels } from '../src/renderer/src/stores/useSoundLevelStore';

it('takes over the two levels and the switches of older versions', () => {
  const levels = readSoundLevels('{"notifications":0.5,"joinLeave":1.5}', 'messages,music');
  expect(levels).toEqual({
    alerts: 0,
    messages: 0,
    voice: 1.5,
    personal: 1.5,
    effects: 0.5,
    streams: 0.5,
    music: 0,
    ownMic: 0.5,
  });
});

it('keeps new levels, also for a kind that used to be off', () => {
  expect(readSoundLevels('{"music":0.8,"alerts":9}', 'music')).toMatchObject({
    music: 0.8,
    alerts: 2,
    voice: 1,
  });
});

it('survives unreadable settings', () => {
  expect(readSoundLevels('{', null).voice).toBe(1);
  expect(readSoundLevels('null', null).voice).toBe(1);
});
