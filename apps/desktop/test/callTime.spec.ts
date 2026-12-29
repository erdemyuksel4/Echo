import { expect, it } from 'vitest';
import { formatCallTime } from '../src/renderer/src/services/callTime';

it('shows how long a call has been running', () => {
  expect(formatCallTime(-300)).toBe('0:00');
  expect(formatCallTime(65_900)).toBe('1:05');
  expect(formatCallTime(3_599_000)).toBe('59:59');
  expect(formatCallTime(3_845_000)).toBe('1:04:05');
  expect(formatCallTime(26 * 3_600_000)).toBe('26:00:00');
});
