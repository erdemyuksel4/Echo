import {
  BellOff,
  CheckCheck,
  Copy,
  CornerUpLeft,
  ImagePlus,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { Channel, Message } from '@echo/shared';
import type { MenuItems } from '../../components/ui/ContextMenu';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore, type GroupItem } from '../../stores/useChatStore';
import { openDialog } from '../../stores/useDialogStore';
import { useDmStore } from '../../stores/useDmStore';
import { isMuted, useMuteStore } from '../../stores/useMuteStore';
import { getInviteCode } from '../invite';
import { copyText, targetMenuItems } from './editMenus';
import { channelManagementItems } from './voiceMenus';

function muteItem(id: string): MenuItems {
  return [
    {
      label: 'Bildirimleri sustur',
      icon: BellOff,
      isChecked: isMuted(id),
      onSelect: () => useMuteStore.getState().toggleMuted(id),
    },
  ];
}

export function textChannelItems(channel: Channel, canManage: boolean): MenuItems {
  const { unreadCounts, markChannelRead } = useChatStore.getState();
  return [
    {
      label: 'Okundu say',
      icon: CheckCheck,
      isDisabled: !unreadCounts[channel.id],
      onSelect: () => markChannelRead(channel.id),
    },
    ...muteItem(channel.id),
    ...channelManagementItems(channel, canManage),
  ];
}

export function directMessageItems(peerId: string, peerName: string): MenuItems {
  const { threads, clearUnread } = useDmStore.getState();
  return [
    {
      label: 'Okundu say',
      icon: CheckCheck,
      isDisabled: !threads.find((t) => t.peerId === peerId)?.unreadCount,
      onSelect: () => clearUnread(peerId),
    },
    ...muteItem(peerId),
    { type: 'separator' },
    {
      label: 'Sohbeti sil',
      icon: Trash2,
      isDanger: true,
      onSelect: () => openDialog({ type: 'deleteConversation', peerId, peerName }),
    },
  ];
}

export function isGroupOwner(group: Pick<GroupItem, 'id' | 'ownerId'>): boolean {
  const { groupSnapshots, activeGroupMeta } = useChatStore.getState();
  const ownerId =
    groupSnapshots[group.id]?.group.ownerId ??
    group.ownerId ??
    (activeGroupMeta?.id === group.id ? activeGroupMeta.ownerId : undefined);
  return Boolean(ownerId) && ownerId === useAuthStore.getState().identity?.userId;
}

export function groupItems(
  group: Pick<GroupItem, 'id' | 'name' | 'ownerId'>,
  host: Window,
  onAddChannel?: () => void,
): MenuItems {
  const { groupSnapshots, unreadCounts, markChannelRead } = useChatStore.getState();
  const unread = (groupSnapshots[group.id]?.channels ?? []).filter((c) => unreadCounts[c.id]);
  const isOwner = isGroupOwner(group);
  return [
    {
      label: 'Davet kodunu kopyala',
      icon: UserPlus,
      onSelect: () =>
        void getInviteCode(group.id).then((code) => copyText(code, host, `${code} kopyalandı`)),
    },
    onAddChannel && { label: 'Kanal ekle', icon: Plus, onSelect: onAddChannel },
    { type: 'separator' },
    {
      label: 'Okundu say',
      icon: CheckCheck,
      isDisabled: unread.length === 0,
      onSelect: () => unread.forEach((c) => markChannelRead(c.id)),
    },
    ...muteItem(group.id),
    { type: 'separator' },
    isOwner && {
      label: 'Fotoğrafı değiştir',
      icon: ImagePlus,
      onSelect: () => openDialog({ type: 'groupPhoto', groupId: group.id, groupName: group.name }),
    },
    {
      label: isOwner ? 'Grubu sil' : 'Gruptan ayrıl',
      icon: isOwner ? Trash2 : LogOut,
      isDanger: true,
      onSelect: () =>
        openDialog({ type: 'leaveGroup', groupId: group.id, groupName: group.name, isOwner }),
    },
  ];
}

export const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '🚀', '👀'];

interface MessageMenuOptions {
  target: Element;
  message: Message;
  text: string;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onOpenThread?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

export function messageItems(options: MessageMenuOptions): MenuItems {
  const { target, message, text, onReact, onReply, onOpenThread, onEdit, onDelete } = options;
  const host = target.ownerDocument.defaultView ?? window;
  return [
    ...targetMenuItems(target, message.channelId),
    { type: 'separator' },
    { type: 'emojis', emojis: QUICK_EMOJIS, onSelect: onReact },
    { label: 'Yanıtla', icon: CornerUpLeft, onSelect: onReply },
    onOpenThread && { label: 'Alt başlık aç', icon: MessageSquare, onSelect: onOpenThread },
    text && { label: 'Metni kopyala', icon: Copy, onSelect: () => void copyText(text, host) },
    { type: 'separator' },
    onEdit && { label: 'Düzenle', icon: Pencil, onSelect: onEdit },
    onDelete && { label: 'Mesajı sil', icon: Trash2, isDanger: true, onSelect: onDelete },
  ];
}

export function directMessageTextItems(target: Element, peerId: string, text: string): MenuItems {
  const host = target.ownerDocument.defaultView ?? window;
  return [
    ...targetMenuItems(target, peerId),
    { type: 'separator' },
    { label: 'Metni kopyala', icon: Copy, onSelect: () => void copyText(text, host) },
  ];
}
