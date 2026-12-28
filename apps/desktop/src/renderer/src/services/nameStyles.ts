import {
  NAME_COLORS,
  NAME_FONTS,
  NameStyleSchema,
  randomNameColor,
  type GroupMember,
  type NameStyle,
} from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useNameStyleStore } from '../stores/useNameStyleStore';
import { serverNow } from './serverClock';
import { wsService } from './websocket';

const STORAGE_KEY = 'echo_name_style';

export interface NameLook {
  color: string;
  fontFamily?: string;
}

export function lookOf(userId: string, style?: Pick<NameStyle, 'color' | 'font'>): NameLook {
  return {
    color: NAME_COLORS[style?.color ?? randomNameColor(userId)].hex,
    ...(style?.font && { fontFamily: NAME_FONTS[style.font].family }),
  };
}

/** Our own choice is kept here, so that groups which are not connected get it later. */
function readOwnStyle(): NameStyle | null {
  try {
    const stored = NameStyleSchema.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? ''));
    return stored.success ? stored.data : null;
  } catch {
    return null;
  }
}

/** Takes over what a group says about somebody, unless something newer is known. */
export function receiveNameStyle(userId: string, style: NameStyle | undefined): void {
  if (!style) return;
  const { styles } = useNameStyleStore.getState();
  if ((styles[userId]?.updatedAt ?? -1) >= style.updatedAt) return;
  useNameStyleStore.setState({ styles: { ...styles, [userId]: style } });
  if (userId !== useAuthStore.getState().identity?.userId) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
  } catch {
    // The groups still have it
  }
}

/** Learns the styles of a group's members and tells it ours when it has an older one. */
export function syncNameStyles(groupId: string, members: GroupMember[]): void {
  const ownId = useAuthStore.getState().identity?.userId;
  if (ownId) receiveNameStyle(ownId, readOwnStyle() ?? undefined);
  for (const { userId, nameStyle } of members) receiveNameStyle(userId, nameStyle);
  const own = ownId && useNameStyleStore.getState().styles[ownId];
  const listed = members.find((m) => m.userId === ownId);
  if (own && listed && (listed.nameStyle?.updatedAt ?? -1) < own.updatedAt) {
    wsService.sendNameStyle(groupId, own);
  }
}

export function saveOwnNameStyle(choice: Pick<NameStyle, 'color' | 'font'>): void {
  const userId = useAuthStore.getState().identity?.userId;
  if (!userId) return;
  const before = useNameStyleStore.getState().styles[userId]?.updatedAt ?? 0;
  const style = { ...choice, updatedAt: Math.max(Math.round(serverNow()), before + 1) };
  receiveNameStyle(userId, style);
  for (const { id } of useChatStore.getState().groups) {
    if (wsService.isConnected(id)) wsService.sendNameStyle(id, style);
  }
}
