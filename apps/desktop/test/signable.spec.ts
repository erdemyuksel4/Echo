import { describe, expect, it } from 'vitest';
import { isAuthTarget, isSignable } from '../src/main/signable';

describe('what the page may have signed', () => {
  it('allows the payloads the app uses', () => {
    expect(isSignable('echo-create-group|Bizimkiler|1700000000000')).toBe(true);
    expect(isSignable('echo-leave-group|abc|1700000000000')).toBe(true);
  });

  it('refuses everything else', () => {
    for (const payload of ['', 'echo-auth|user|1', 'pay|1000', 'echo-create-groupx|a|1', null, 5]) {
      expect(isSignable(payload)).toBe(false);
    }
    expect(isSignable(`echo-profile|${'x'.repeat(2000)}`)).toBe(false);
  });

  it('keeps separators out of sign-in targets', () => {
    expect(isAuthTarget('invite:abc-123')).toBe(true);
    expect(isAuthTarget('user|1')).toBe(false);
  });
});
