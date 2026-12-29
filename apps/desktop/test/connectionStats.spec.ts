import { describe, expect, it } from 'vitest';
import { usedConnection } from '../src/renderer/src/services/connectionStats';

const pair = (id: string, local: string, seconds?: number): [string, object] => [
  id,
  {
    type: 'candidate-pair',
    state: 'succeeded',
    nominated: true,
    localCandidateId: local,
    remoteCandidateId: 'friend',
    currentRoundTripTime: seconds,
  },
];
const report = (selected: string | undefined, ...pairs: [string, object][]): RTCStatsReport =>
  new Map<string, object>([
    ...pairs,
    ['home', { type: 'local-candidate', candidateType: 'host' }],
    ['relay', { type: 'local-candidate', candidateType: 'relay' }],
    ['friend', { type: 'remote-candidate', candidateType: 'srflx' }],
    ['T', { type: 'transport', selectedCandidatePairId: selected }],
  ]) as unknown as RTCStatsReport;

describe('delay to a friend', () => {
  it('is that of the way in use, not of those in reserve', () => {
    const stats = report('direct', pair('relayed', 'relay', 0.19), pair('direct', 'home', 0.0312));
    expect(usedConnection(stats)).toMatchObject({ rttMs: 31, type: 'srflx' });
  });

  it('says when the way leads through a relay', () => {
    const stats = report('relayed', pair('direct', 'home', 0.03), pair('relayed', 'relay', 0.19));
    expect(usedConnection(stats)).toMatchObject({ rttMs: 190, type: 'relay' });
  });

  it('is unknown before anything was measured', () => {
    expect(usedConnection(report(undefined)).rttMs).toBeNull();
    expect(usedConnection(report('direct', pair('direct', 'home'))).rttMs).toBeNull();
  });
});
