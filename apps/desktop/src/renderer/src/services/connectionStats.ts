export type CandidateType = 'host' | 'srflx' | 'relay' | 'unknown';

export interface UsedConnection {
  /** Milliseconds there and back, or null before the first measurement. */
  rttMs: number | null;
  localType?: string;
  remoteType?: string;
  /** Whether the way leads through a relay, on either side. */
  type: CandidateType;
}

type Stats = Pick<RTCStatsReport, 'get' | 'forEach'>;

/**
 * The one way that carries the voice. Others stay open in reserve and are measured as well, often
 * with a much longer delay, so they must not count.
 */
export function usedConnection(stats: Stats): UsedConnection {
  let pair: RTCIceCandidatePairStats | undefined;
  stats.forEach((report: { type: string; selectedCandidatePairId?: string }) => {
    if (report.type !== 'transport' || !report.selectedCandidatePairId) return;
    pair ??= stats.get(report.selectedCandidatePairId) as RTCIceCandidatePairStats | undefined;
  });
  if (!pair) return { rttMs: null, type: 'unknown' };

  const typeOf = (id: string): string | undefined =>
    (stats.get(id) as { candidateType?: string } | undefined)?.candidateType;
  const localType = typeOf(pair.localCandidateId);
  const remoteType = typeOf(pair.remoteCandidateId);
  const seconds = pair.currentRoundTripTime;
  return {
    rttMs: seconds === undefined ? null : Math.round(seconds * 1000),
    localType,
    remoteType,
    type:
      localType === 'relay' ? 'relay' : ((remoteType ?? localType ?? 'unknown') as CandidateType),
  };
}
