import { describe, expect, it } from 'vitest';
import { deriveUserId } from '@echo/shared';
import { EventLimiter, routeGroupPhoto, routeGroupPhotoRequest } from '../src/durable/groupPhoto';

const photo = {
  groupId: 'g1',
  image: 'UklGRabcd',
  updatedAt: 1,
  pubkey: 'a'.repeat(64),
  sig: 'b'.repeat(128),
};

const author = deriveUserId(photo.pubkey);

describe('group photo relay', () => {
  it('lets those with the permission send their own to everybody', () => {
    expect(routeGroupPhoto({ photo }, 'G1', author, true)).toEqual({ kind: 'broadcast', photo });
    expect(routeGroupPhoto({ photo }, 'g1', author, false)).toBeNull();
    // An old picture of somebody else cannot be made the new one.
    expect(routeGroupPhoto({ photo }, 'g1', 'other', true)).toBeNull();
  });

  it('lets a member hand it to one person', () => {
    expect(routeGroupPhoto({ photo, targetUserId: 'u2' }, 'g1', 'member', false)).toEqual({
      kind: 'send',
      toUserId: 'u2',
      photo,
    });
  });

  it('drops other groups, large and malformed pictures', () => {
    expect(routeGroupPhoto({ photo }, 'g2', author, true)).toBeNull();
    expect(routeGroupPhoto(null, 'g1', author, true)).toBeNull();
    const large = { ...photo, image: `UklGR${'A'.repeat(100_000)}` };
    expect(routeGroupPhoto({ photo: large }, 'g1', author, true)).toBeNull();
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
