const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long a poll still runs, in its largest unit. */
export function formatTimeLeft(ms: number): string {
  if (ms >= DAY) return `${Math.round(ms / DAY)} gün kaldı`;
  if (ms >= HOUR) return `${Math.round(ms / HOUR)} saat kaldı`;
  return ms >= MINUTE ? `${Math.round(ms / MINUTE)} dakika kaldı` : 'birazdan bitiyor';
}

export function formatPollLength(hours: number): string {
  if (hours < 24) return `${hours} saat`;
  return hours % 168 === 0 ? `${hours / 168} hafta` : `${hours / 24} gün`;
}
