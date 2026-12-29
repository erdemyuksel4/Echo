import { useEffect, useState } from 'react';
import { useAuthStore } from '../stores/useAuthStore';
import { useGroupSettingsStore } from '../stores/useGroupSettingsStore';
import { useCan } from '../services/permissions';
import { formatUntil } from '../services/moderation';

/** Until when this person may not write in the group, or 0. Ends by itself when the time is up. */
export function useSilencedUntil(groupId: string | null, userId: string | undefined): number {
  const until = useGroupSettingsStore((s) => s.silences[groupId ?? '']?.[userId ?? '']) ?? 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (until <= Date.now()) return;
    // Timers cannot wait longer than this; it is simply set again.
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(until - Date.now() + 200, 2_000_000_000),
    );
    return () => clearTimeout(timer);
  }, [until, now]);
  return until > Math.max(now, Date.now()) ? until : 0;
}

/** Why we may not write in this group, or null. */
export function useWriteBlock(groupId: string | null): string | null {
  const userId = useAuthStore((s) => s.identity?.userId);
  const until = useSilencedUntil(groupId, userId);
  const canWrite = useCan(groupId, 'sendMessages');
  if (until) return `Bu grupta susturuldun. ${formatUntil(until)} tekrar yazabilirsin.`;
  return canWrite ? null : 'Bu grupta mesaj yazma yetkin yok.';
}
