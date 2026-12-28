import { expect, it } from 'vitest';
import { publicPresence } from '../presence';

it('shows the others what a person chose', () => {
  expect(publicPresence([])).toEqual({ status: 'offline' });
  expect(publicPresence([undefined])).toEqual({ status: 'online' });
  expect(publicPresence(['idle'])).toEqual({ status: 'online', presence: 'idle' });
  expect(publicPresence(['busy', 'online'])).toEqual({ status: 'online', presence: 'busy' });
});

it('never tells that somebody is hiding', () => {
  expect(publicPresence(['invisible'])).toEqual({ status: 'offline' });
  expect(publicPresence(['online', 'invisible'])).toEqual({ status: 'offline' });
});

it('is only away when every device is', () => {
  expect(publicPresence(['idle', 'online'])).toEqual({ status: 'online' });
});
