import { SERVER_HTTP_URL } from '../config';

const SYNC_TIMEOUT_MS = 4000;

/** Server time at a reading of the monotonic clock, which nobody can set. */
let reference: { serverTime: number; at: number } | null = null;
let running: Promise<void> | null = null;

async function readServerTime(): Promise<void> {
  const startedAt = performance.now();
  try {
    const response = await fetch(`${SERVER_HTTP_URL}/api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    const { timestamp } = (await response.json()) as { timestamp?: unknown };
    if (typeof timestamp !== 'number') return;
    // The server read its clock about halfway between our question and its answer.
    const at = (startedAt + performance.now()) / 2;
    reference = { serverTime: timestamp, at };
  } catch (err) {
    console.warn('Server time could not be read:', err);
  }
}

/** Asks for the server's time again, for example after it refused one of our signatures. */
export function syncServerClock(): Promise<void> {
  running ??= readServerTime().finally(() => {
    running = null;
  });
  return running;
}

/** The server's time; the computer's own clock may be wrong and is only used without an answer. */
export function serverNow(): number {
  if (!reference) return Date.now();
  return Math.round(reference.serverTime + performance.now() - reference.at);
}

/** For signatures, which the server only accepts within a minute of its own time. */
export async function signingTime(): Promise<number> {
  if (!reference) await syncServerClock();
  return serverNow();
}
