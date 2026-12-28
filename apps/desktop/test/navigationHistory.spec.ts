import { expect, it } from 'vitest';
import { NavigationHistory } from '../src/renderer/src/services/navigationHistory';

const all = (): boolean => true;
function visited(...places: string[]): NavigationHistory<string> {
  const history = new NavigationHistory<string>((a, b) => a === b);
  places.forEach((place) => history.visit(place));
  return history;
}

it('goes back and forward and stops at both ends', () => {
  const history = visited('a', 'b', 'b', 'c');
  expect([history.move(-1, all), history.move(-1, all), history.move(-1, all)]).toEqual([
    'b',
    'a',
    null,
  ]);
  expect([history.move(1, all), history.move(1, all), history.move(1, all)]).toEqual([
    'b',
    'c',
    null,
  ]);
});

it('forgets the way forward after going somewhere new', () => {
  const history = visited('a', 'b');
  history.move(-1, all);
  history.visit('c');
  expect(history.move(1, all)).toBeNull();
  expect(history.move(-1, all)).toBe('a');
});

it('skips places that are gone', () => {
  const history = visited('a', 'deleted', 'a', 'b');
  expect(history.move(-1, (place) => place !== 'deleted')).toBe('a');
  expect(history.move(-1, (place) => place !== 'deleted')).toBeNull();
});
