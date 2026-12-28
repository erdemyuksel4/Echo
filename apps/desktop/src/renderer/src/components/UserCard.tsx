import React from 'react';
import { Settings } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { openProfile, openUserMenu } from '../services/menus/userMenu';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';

export const UserCard: React.FC = () => {
  const identity = useAuthStore((s) => s.identity);
  const openSettings = useOverlayStore((s) => s.openSettings);
  if (!identity) return null;

  return (
    <div
      className="panel flex shrink-0 items-center gap-3 p-3"
      onContextMenu={(e) => openUserMenu(e, identity)}
    >
      <button
        type="button"
        aria-label="Profilini göster"
        onClick={(e) => openProfile(e, identity)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
      >
        <Avatar
          id={identity.userId}
          name={identity.displayName}
          color={identity.avatarColor}
          size={38}
        />
        <span className="min-w-0 flex-1">
          <UserName userId={identity.userId} className="block truncate text-sm font-semibold">
            {identity.displayName}
          </UserName>
          <span className="block text-xs text-emerald-400">Çevrimiçi</span>
        </span>
      </button>
      <button
        type="button"
        className="icon-button"
        title="Ayarlar"
        onClick={() => openSettings('voice')}
      >
        <Settings className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
};
