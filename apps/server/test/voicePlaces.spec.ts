import { describe, expect, it } from 'vitest';
import { findReplaced, isPlaceHeld } from '../src/durable/voicePlaces';

const pc = { userId: 'ada', authenticated: true, deviceId: 'pc', voiceChannelId: 'v1' };
const phone = { userId: 'ada', authenticated: true, deviceId: 'phone' };

describe('voice places', () => {
  it('belong to the connection that joined', () => {
    expect(isPlaceHeld([pc, phone], 'ada', 'v1')).toBe(true);
    expect(isPlaceHeld([phone], 'ada', 'v1')).toBe(false);
    expect(isPlaceHeld([pc], 'ada', 'v2')).toBe(false);
    expect(isPlaceHeld([pc], 'bora', 'v1')).toBe(false);
    expect(isPlaceHeld([{ ...pc, authenticated: false }], 'ada', 'v1')).toBe(false);
  });

  it('are taken over only by the same person on the same device', () => {
    const next = { userId: 'ada', authenticated: true, deviceId: 'pc' };
    expect(findReplaced([pc, phone], next)).toEqual([pc]);
    expect(findReplaced([pc], { ...next, userId: 'bora' })).toEqual([]);
    expect(findReplaced([pc, phone], { userId: 'ada', authenticated: true })).toEqual([]);
  });
});
