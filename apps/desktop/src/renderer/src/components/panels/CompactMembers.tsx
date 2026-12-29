import React from 'react';
import { Users } from 'lucide-react';
import { openProfile, openUserMenu } from '../../services/menus/userMenu';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import { PRESENCE_LOOKS, shownPresence, usePresenceStore } from '../../stores/usePresenceStore';
import { Avatar } from '../ui/Avatar';
import { colorFor } from '../ui/colors';
import { CompactPanel } from './CompactPanel';

/** Only the pictures of the people who are online. */
export const CompactMembers: React.FC<{ full: React.ReactNode }> = ({ full }) => {
  const members = useChatStore((s) => s.members);
  const identity = useAuthStore((s) => s.identity);
  const ownMode = usePresenceStore((s) => s.mode);
  const online = members.filter((m) => m.status === 'online');
  return (
    <CompactPanel
      id="members"
      label={`Üyeleri göster, ${online.length} çevrimiçi`}
      icon={
        <span className="flex flex-col items-center text-fg-soft">
          <Users className="h-5 w-5" />
          <span className="text-[11px] font-semibold leading-4">{online.length}</span>
        </span>
      }
      full={full}
    >
      {online.map((member) => {
        const { userId, displayName } = member;
        const isLocal = userId === identity?.userId;
        const avatarColor = (isLocal && identity?.avatarColor) || colorFor(userId);
        const user = { userId, displayName, avatarColor };
        const look = PRESENCE_LOOKS[shownPresence(member, isLocal, ownMode)];
        return (
          <button
            key={userId}
            type="button"
            title={`${displayName} (${look.label})`}
            aria-label={displayName}
            onClick={(e) => openProfile(e, user)}
            onContextMenu={(e) => openUserMenu(e, user)}
            className="relative shrink-0 rounded-full"
          >
            <Avatar id={userId} name={displayName} color={avatarColor} size={38} />
            <span
              className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-[3px] ring-panel ${look.dot}`}
            />
          </button>
        );
      })}
    </CompactPanel>
  );
};
