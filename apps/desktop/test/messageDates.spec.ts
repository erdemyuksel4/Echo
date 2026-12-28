import { expect, it } from 'vitest';
import {
  formatDay,
  formatMessageTime,
  startsNewDay,
} from '../src/renderer/src/services/messageDates';

const at = (day: number, hour: number): number => new Date(2026, 11, day, hour, 5).getTime();
const now = at(28, 14);

it('adds the date to every message that is not from today', () => {
  expect(formatMessageTime(at(28, 9), now)).toBe('09:05');
  expect(formatMessageTime(at(27, 23), now)).toBe('Dün 23:05');
  expect(formatMessageTime(at(3, 9), now)).toBe('03.12.2026 09:05');
});

it('names the day on the line between two days', () => {
  expect(formatDay(at(28, 0), now)).toBe('Bugün');
  expect(formatDay(at(27, 23), now)).toBe('Dün');
  expect(formatDay(at(3, 9), now)).toBe('3 Aralık 2026 Perşembe');
});

it('draws a line at the first message and at midnight only', () => {
  expect(startsNewDay(at(28, 0), undefined)).toBe(true);
  expect(startsNewDay(at(28, 0), at(27, 23))).toBe(true);
  expect(startsNewDay(at(28, 23), at(28, 0))).toBe(false);
});
