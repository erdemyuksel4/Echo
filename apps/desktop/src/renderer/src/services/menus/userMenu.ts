import type React from 'react';
import { AtSign, Copy, MessageSquare, UserMinus } from 'lucide-react';
import type { MenuItems } from '../../components/ui/ContextMenu';
import { colorFor } from '../../components/ui/colors';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import { useChatWindowStore } from '../../stores/useChatWindowStore';
import { useDmStore, type ActivePeer } from '../../stores/useDmStore';
import { openDialog } from '../../stores/useDialogStore';
import { openMenu } from '../../stores/useMenuStore';
import { openProfileCard } from '../../stores/useProfileCardStore';
import { isPanelDetached } from '../../stores/usePanelWindowStore';
import { removeMember } from '../invite';
import { revealChat } from '../panelWindows';
import { showChat } from '../views';
import { isGroupOwner } from './conversationMenus';
import { addToDraft, copyText } from './editMenus';
import {
  MUSIC_BOT_ID,
  musicBotItems,
  ownControlItems,
  settingsItem,
  volumeItems,
} from './voiceMenus';

export interface MenuUser {
  userId: string;
  displayName: string;
  avatarColor?: string;
}

export function openDirectMessages(peer: ActivePeer): void {
  useDmStore.getState().setActivePeer(peer);
  useChatStore.getState().setActiveGroup(null);
  revealChat();
}

function mention(name: string): void {
  showChat();
  const conversationId = isPanelDetached('chat')
    ? useChatWindowStore.getState().conversationId
    : useChatStore.getState().activeChannelId;
  if (conversationId) addToDraft(conversationId, `@${name}`);
  revealChat();
}

/** The owner may take members out of the open group. */
function removalItems({ userId, displayName }: MenuUser): MenuItems {
  const { activeGroupMeta: group, members } = useChatStore.getState();
  if (!group || !isGroupOwner(group) || !members.some((m) => m.userId === userId)) return [];
  return [
    { type: 'separator' },
    {
      label: 'Gruptan çıkar',
      icon: UserMinus,
      isDanger: true,
      onSelect: () =>
        openDialog({
          type: 'confirm',
          title: `${displayName} gruptan çıkarılsın mı?`,
          text: `${group.name} grubunu artık göremez. Yazdığı mesajlar kalır. Geri dönmemesi için davet kodunu da yenile.`,
          action: 'Gruptan çıkar',
          onConfirm: () => removeMember(group.id, userId),
        }),
    },
  ];
}

export function userMenuItems(user: MenuUser, host: Window): MenuItems {
  const { userId, displayName, avatarColor } = user;
  if (userId === MUSIC_BOT_ID) return musicBotItems();
  const copyItem = {
    label: 'Adı kopyala',
    icon: Copy,
    onSelect: () => void copyText(displayName, host),
  };
  if (userId === useAuthStore.getState().identity?.userId) {
    return [...ownControlItems(), { type: 'separator' }, copyItem, ...settingsItem()];
  }
  if (userId.startsWith('bot-')) return [...volumeItems(userId), copyItem];
  return [
    {
      label: 'Mesaj gönder',
      icon: MessageSquare,
      onSelect: () =>
        openDirectMessages({
          peerId: userId,
          peerName: displayName,
          peerColor: avatarColor ?? colorFor(userId),
        }),
    },
    { label: 'Bahset', icon: AtSign, onSelect: () => mention(displayName) },
    { type: 'separator' },
    ...volumeItems(userId),
    { type: 'separator' },
    copyItem,
    ...removalItems(user),
  ];
}

/** What a left click on a person does. Bots have no profile, so they show their menu. */
export function openProfile(event: React.MouseEvent, user: MenuUser): void {
  if (user.userId.startsWith('bot-')) openUserMenu(event, user);
  else openProfileCard(event, user);
}

export function openUserMenu(event: React.MouseEvent, user: MenuUser): void {
  const host = (event.target as Element).ownerDocument.defaultView ?? window;
  openMenu(event, user.displayName, userMenuItems(user, host));
}
