import React, { useEffect, useState } from 'react';
import { Ban, Hash, Settings, Shield, UserPlus, Users } from 'lucide-react';
import type { Channel, GroupMember, Role } from '@echo/shared';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useOwnPermissions } from '../services/permissions';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useRoleStore } from '../stores/useRoleStore';
import { BansTab } from './groupSettings/BansTab';
import { ChannelsTab } from './groupSettings/ChannelsTab';
import { GeneralTab } from './groupSettings/GeneralTab';
import { InvitesTab } from './groupSettings/InvitesTab';
import { MembersTab } from './groupSettings/MembersTab';
import { RolesTab } from './groupSettings/RolesTab';
import { SettingsFrame, type SettingsTabItem } from './ui/SettingsFrame';

type Tab = 'general' | 'channels' | 'invites' | 'roles' | 'members' | 'bans';

const NO_ROLES: Role[] = [];
const NO_CHANNELS: Channel[] = [];
const NO_MEMBERS: GroupMember[] = [];

export const GroupSettingsDialog: React.FC<{
  groupId: string;
  groupName: string;
  onClose: () => void;
}> = ({ groupId, groupName, onClose }) => {
  const [tab, setTab] = useState<Tab>('general');
  const roles = useRoleStore((s) => s.roles[groupId]) ?? NO_ROLES;
  const snapshot = useChatStore((s) => s.groupSnapshots[groupId]);
  const isKnown = useChatStore((s) => s.groups.some((g) => g.id === groupId));
  const myUserId = useAuthStore((s) => s.identity?.userId);
  const own = useOwnPermissions(groupId);
  useEscapeClose(true, onClose);

  // Removed from the group, or it was deleted, while this was open.
  useEffect(() => {
    if (!isKnown) onClose();
  }, [isKnown, onClose]);

  const allTabs: (SettingsTabItem<Tab> & { isShown: boolean })[] = [
    { id: 'general', label: 'Genel', icon: Settings, isShown: true },
    { id: 'channels', label: 'Kanallar', icon: Hash, isShown: own.has('manageChannels') },
    {
      id: 'invites',
      label: 'Davetler',
      icon: UserPlus,
      isShown: own.has('manageGroup') || own.has('inviteMembers'),
    },
    { id: 'roles', label: 'Roller', icon: Shield, isShown: own.has('manageRoles') },
    { id: 'members', label: 'Üyeler', icon: Users, isShown: true },
    { id: 'bans', label: 'Yasaklılar', icon: Ban, isShown: own.has('banMembers') },
  ];
  const tabs = allTabs.filter((t) => t.isShown);
  const shown = tabs.some((t) => t.id === tab) ? tab : 'general';
  const name = snapshot?.group.name ?? groupName;
  const channels = snapshot?.channels ?? NO_CHANNELS;
  const members = snapshot?.members ?? NO_MEMBERS;

  return (
    <SettingsFrame
      title={`${name} ayarları`}
      label="Grup ayarları"
      tabs={tabs}
      activeTab={shown}
      onTab={setTab}
      onClose={onClose}
    >
      {shown === 'general' && (
        <GeneralTab
          groupId={groupId}
          groupName={name}
          channels={channels}
          isOwner={snapshot !== undefined && snapshot.group.ownerId === myUserId}
        />
      )}
      {shown === 'channels' && <ChannelsTab groupId={groupId} channels={channels} />}
      {shown === 'invites' && <InvitesTab groupId={groupId} />}
      {shown === 'roles' && <RolesTab groupId={groupId} roles={roles} members={members} />}
      {shown === 'members' && <MembersTab groupId={groupId} roles={roles} members={members} />}
      {shown === 'bans' && <BansTab groupId={groupId} />}
    </SettingsFrame>
  );
};
