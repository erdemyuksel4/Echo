import { SILENCE_MINUTES, WsClientEvents } from '@echo/shared';
import { wsService } from './websocket';

export const SILENCE_LABELS: Record<(typeof SILENCE_MINUTES)[number], string> = {
  10: '10 dakika',
  60: '1 saat',
  1440: '1 gün',
  10080: '1 hafta',
};

export function formatUntil(time: number): string {
  const date = new Date(time);
  const clock = date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return `Saat ${clock} olunca`;
  const day = date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  return `${day}, saat ${clock} olunca`;
}

/** 0 minutes lets the person write again. */
export const silenceMember = (groupId: string, userId: string, minutes: number): void =>
  wsService.changeGroup(groupId, WsClientEvents.MEMBER_SILENCE, { userId, minutes });

export const disconnectMember = (groupId: string, userId: string): void =>
  wsService.changeGroup(groupId, WsClientEvents.MEMBER_DISCONNECT, { userId });
