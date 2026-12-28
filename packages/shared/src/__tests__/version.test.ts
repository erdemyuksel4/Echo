import { describe, expect, it } from 'vitest';
import { isTooOld } from '../version';

describe('isTooOld', () => {
  it('compares the numbers, not the text', () => {
    expect(isTooOld('0.1.84', '0.1.85')).toBe(true);
    expect(isTooOld('0.1.85', '0.1.85')).toBe(false);
    expect(isTooOld('0.1.100', '0.1.85')).toBe(false);
    expect(isTooOld('0.2.0', '0.1.85')).toBe(false);
  });

  it('counts an app that says nothing or nonsense as old', () => {
    expect(isTooOld(undefined, '0.1.85')).toBe(true);
    expect(isTooOld('yeni', '0.1.85')).toBe(true);
  });

  it('refuses nobody without a minimum', () => {
    expect(isTooOld(undefined, undefined)).toBe(false);
    expect(isTooOld(undefined, '')).toBe(false);
  });
});
