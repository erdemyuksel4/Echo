import { useChatStore } from '../stores/useChatStore';
import { useDmStore } from '../stores/useDmStore';

export interface UnreadSources {
  /** Per channel. */
  counts: Record<string, number>;
  threads: { unreadCount: number }[];
}

export const totalUnread = ({ counts, threads }: UnreadSources): number =>
  Object.values(counts).reduce((sum, count) => sum + count, 0) +
  threads.reduce((sum, { unreadCount }) => sum + unreadCount, 0);

/** Keeps the number on Echo's taskbar button equal to what is still unread. */
export function startUnreadBadge(): () => void {
  let shown: number | null = null;
  const update = (): void => {
    const count = totalUnread({
      counts: useChatStore.getState().unreadCounts,
      threads: useDmStore.getState().threads,
    });
    if (count === shown) return;
    shown = count;
    void window.echoApi?.setBadgeCount(count);
  };
  update();
  const stops = [useChatStore.subscribe(update), useDmStore.subscribe(update)];
  return () => stops.forEach((stop) => stop());
}
