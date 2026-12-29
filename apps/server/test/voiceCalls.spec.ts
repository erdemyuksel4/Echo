import { beforeEach, describe, expect, it } from 'vitest';
import { VoiceCalls } from '../src/durable/voiceCalls';
import { testSql } from './sqlite';

const NOW = 1_800_000_000_000;

describe('voice calls', () => {
  let calls: VoiceCalls;
  beforeEach(() => {
    calls = new VoiceCalls(testSql(''));
    calls.prepare();
  });

  it('counts from the first person, whoever comes and goes', () => {
    expect(calls.update('v', false, NOW)).toBeUndefined();
    expect(calls.update('v', true, NOW)).toBe(NOW);
    expect(calls.update('v', true, NOW + 5000)).toBe(NOW);
    expect(calls.update('other', true, NOW + 6000)).toBe(NOW + 6000);
  });

  it('goes on after a short interruption', () => {
    calls.update('v', true, NOW);
    calls.update('v', false, NOW + 60_000);
    calls.update('v', false, NOW + 80_000);
    expect(calls.update('v', true, NOW + 85_000)).toBe(NOW);
  });

  it('starts anew once everybody has been gone', () => {
    calls.update('v', true, NOW);
    calls.update('v', false, NOW + 60_000);
    expect(calls.update('v', true, NOW + 90_000)).toBe(NOW + 90_000);
  });

  it('forgets a deleted channel', () => {
    calls.update('v', true, NOW);
    calls.forget('v');
    expect(calls.update('v', true, NOW + 1000)).toBe(NOW + 1000);
  });
});
