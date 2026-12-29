const DAY_MS = 24 * 60 * 60_000;

const startOfDay = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

/** 0 for today, 1 for yesterday. Rounded, because days with a clock change are not 24 hours. */
const daysAgo = (time: number, now: number): number =>
  Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);

// Kept, because making one takes far longer than using it and every message needs several.
const CLOCK = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const DATE = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const FULL_DATE = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'full', timeStyle: 'short' });

const clock = (time: number): string => CLOCK.format(time);

/** Beside a name: only the time for today, with the date for everything older. */
export function formatMessageTime(time: number, now: number): string {
  const days = daysAgo(time, now);
  if (days <= 0) return clock(time);
  if (days === 1) return `Dün ${clock(time)}`;
  return `${DATE.format(time)} ${clock(time)}`;
}

export const formatClock = clock;

export const formatFullDate = (time: number): string => FULL_DATE.format(time);

/** For the line between two days. */
export function formatDay(time: number, now: number): string {
  const days = daysAgo(time, now);
  if (days <= 0) return 'Bugün';
  if (days === 1) return 'Dün';
  return new Date(time).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  });
}

export const startsNewDay = (time: number, previous: number | undefined): boolean =>
  previous === undefined || startOfDay(time) !== startOfDay(previous);
