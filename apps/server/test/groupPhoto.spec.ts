import { describe, expect, it } from 'vitest';
import { EventLimiter, routeGroupPhoto, routeGroupPhotoRequest } from '../src/durable/groupPhoto';

const photo = {
  groupId: 'g1',
  image: 'UklGRabcd',
  updatedAt: 1,
  pubkey: 'a'.repeat(64),
  sig: 'b'.repeat(128),
};

describe('group photo relay', () => {
  it('lets only the owner send to everybody', () => {
    expect(routeGroupPhoto({ photo }, 'G1', 'owner')).toEqual({ kind: 'broadcast', photo });
    expect(routeGroupPhoto({ photo }, 'g1', 'admin')).toBeNull();
    expect(routeGroupPhoto({ photo }, 'g1', 'member')).toBeNull();
  });

  it('lets a member hand it to one person', () => {
    expect(routeGroupPhoto({ photo, targetUserId: 'u2' }, 'g1', 'member')).toEqual({
      kind: 'send',
      toUserId: 'u2',
      photo,
    });
  });

  it('drops other groups, large and malformed pictures', () => {
    expect(routeGroupPhoto({ photo }, 'g2', 'owner')).toBeNull();
    expect(routeGroupPhoto(null, 'g1', 'owner')).toBeNull();
    const large = { ...photo, image: `UklGR${'A'.repeat(100_000)}` };
    expect(routeGroupPhoto({ photo: large }, 'g1', 'owner')).toBeNull();
  });

  it('tells the holder who asks', () => {
    expect(routeGroupPhotoRequest({ targetUserId: 'u2', knownUpdatedAt: 5 }, 'u1')).toEqual({
      toUserId: 'u2',
      request: { fromUserId: 'u1', knownUpdatedAt: 5 },
    });
    expect(routeGroupPhotoRequest({ targetUserId: 'u1', knownUpdatedAt: 0 }, 'u1')).toBeNull();
    expect(routeGroupPhotoRequest({ targetUserId: 'u2' }, 'u1')).toBeNull();
  });

  it('limits how often one person can send', () => {
    const limiter = new EventLimiter(2, 1000);
    expect([0, 1, 2].map((now) => limiter.allows('u1', now))).toEqual([true, true, false]);
    expect(limiter.allows('u2', 2)).toBe(true);
    expect(limiter.allows('u1', 1000)).toBe(true);
  });
});
