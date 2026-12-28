import { useEffect, useState } from 'react';
import { serverNow } from '../services/serverClock';

const REFRESH_MS = 15_000;

/** The time on the server, renewed while the poll is running. */
export function usePollClock(endsAt: number): number {
  const [now, setNow] = useState(serverNow);
  const hasEnded = now >= endsAt;
  useEffect(() => {
    setNow(serverNow());
    if (hasEnded) return;
    const timer = setInterval(() => setNow(serverNow()), REFRESH_MS);
    // Votes stop counting at once, not with the next tick
    const last = setTimeout(
      () => setNow(serverNow()),
      Math.min(Math.max(0, endsAt - serverNow()) + 50, 2 ** 31 - 1),
    );
    return () => {
      clearInterval(timer);
      clearTimeout(last);
    };
  }, [endsAt, hasEnded]);
  return now;
}
