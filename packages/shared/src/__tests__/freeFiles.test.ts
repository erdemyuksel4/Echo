import { expect, it } from 'vitest';
import { FREE_SHARE_MS, isFreeToTake } from '../index';

it('lets everybody take a file in its first five minutes only', () => {
  const file = { sharedAt: 1_000 };
  expect(FREE_SHARE_MS).toBe(300_000);
  expect(isFreeToTake(file, 1_000)).toBe(true);
  expect(isFreeToTake(file, 1_000 + FREE_SHARE_MS - 1)).toBe(true);
  expect(isFreeToTake(file, 1_000 + FREE_SHARE_MS)).toBe(false);
});
