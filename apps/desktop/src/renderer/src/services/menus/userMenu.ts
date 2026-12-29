import type React from 'react';
import {
  AtSign,
  Ban,
  Copy,
  MessageSquare,
  MessageSquareOff,
  MicOff,
  UserMinus,
} from 'lucide-react';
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
import { coversAll } from '@echo/shared';
import { rolesOf } from '../../stores/useRoleStore';
import { useGroupSettingsStore } from '../../stores/useGroupSettingsStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { banMember, removeMember } from '../invite';
import { disconnectMember, silenceMember } from '../moderation';
import { can, canActOn, ownPermissions } from '../permissions';
import { wsService } from '../websocket';
import { revealChat } from '../panelWindows';
import { showChat } from '../views';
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

/** The roles of the open group that we may give to this person. */
function roleItems(userId: string): MenuItems {
  const { activeGroupId, members } = useChatStore.getState();
  const member = members.find((m) => m.userId === userId);
  if (!activeGroupId || !member || !can(activeGroupId, 'manageRoles')) return [];
  if (!canActOn(activeGroupId, userId)) return [];
  const own = ownPermissions(activeGroupId);
  const roles = rolesOf(activeGroupId).filter((role) => coversAll(own, role.permissions));
  return [
    { type: 'separator' },
    ...roles.map((role) => {
      const hasRole = member.roleIds?.includes(role.id) ?? false;
      return {
        label: `Rol: ${role.name}`,
        isChecked: hasRole,
        onSelect: () =>
          wsService.setMemberRole(activeGroupId, { userId, roleId: role.id, hasRole: !hasRole }),
      };
    }),
  ];
}

/** What our permissions allow against a member of the open group. */
function moderationItems({ userId, displayName }: MenuUser): MenuItems {
  const group = useChatStore.getState().activeGroupMeta;
  if (!group || !canActOn(group.id, userId)) return [];
  const until = useGroupSettingsStore.getState().silences[group.id]?.[userId] ?? 0;
  const isSilenced = until > Date.now();
  const isInVoice = Object.values(useVoiceStore.getState().channelParticipants).some((list) =>
    list.some((p) => p.userId === userId),
  );
  return [
    { type: 'separator' },
    can(group.id, 'silenceMembers') && {
      label: isSilenced ? 'Susturmayı kaldır' : '1 saat sustur',
      icon: MessageSquareOff,
      onSelect: () => silenceMember(group.id, userId, isSilenced ? 0 : 60),
    },
    isInVoice &&
      can(group.id, 'disconnectMembers') && {
        label: 'Sesten çıkar',
        icon: MicOff,
        onSelect: () => disconnectMember(group.id, userId),
      },
    can(group.id, 'kickMembers') && {
      label: 'Gruptan çıkar',
      icon: UserMinus,
      isDanger: true,
      onSelect: () =>
        openDialog({
          type: 'confirm',
          title: `${displayName} gruptan çıkarılsın mı?`,
          text: `${group.name} grubunu artık göremez. Yazdığı mesajlar kalır. Davet kodu da yenilenir.`,
          action: 'Gruptan çıkar',
          onConfirm: () => removeMember(group.id, userId),
        }),
    },
    can(group.id, 'banMembers') && {
      label: 'Yasakla',
      icon: Ban,
      isDanger: true,
      onSelect: () =>
        openDialog({
          type: 'confirm',
          title: `${displayName} yasaklansın mı?`,
          text: `${group.name} grubundan çıkarılır, davet kodu yenilenir. Yasağı kaldırana kadar bu hesapla geri gelemez.`,
          action: 'Yasakla',
          onConfirm: () => banMember(group.id, userId),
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
    ...roleItems(userId),
    ...moderationItems(user),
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
