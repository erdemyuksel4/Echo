import { expect, it } from 'vitest';
import { ALERT_SOUNDS, findAlertSound } from '../src/renderer/src/services/alertSounds';

it('has different sounds, all short', () => {
  expect(new Set(ALERT_SOUNDS.map((s) => s.id)).size).toBe(ALERT_SOUNDS.length);
  for (const { tones } of ALERT_SOUNDS) {
    expect(Math.max(...tones.map(([, start, length]) => start + length))).toBeLessThan(1);
  }
});

it('falls back to the first for a sound that no longer exists', () => {
  expect(findAlertSound('drop').label).toBe('Damla');
  expect(findAlertSound('removed')).toBe(ALERT_SOUNDS[0]);
});
