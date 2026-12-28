import React from 'react';
import { Settings } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { openUserMenu } from '../services/menus/userMenu';
import { Avatar } from './ui/Avatar';

export const UserCard: React.FC = () => {
  const identity = useAuthStore((s) => s.identity);
  const openSettings = useOverlayStore((s) => s.openSettings);
  if (!identity) return null;

  return (
    <div
      className="panel flex shrink-0 items-center gap-3 p-3"
      onContextMenu={(e) => openUserMenu(e, identity)}
    >
      <Avatar
        id={identity.userId}
        name={identity.displayName}
        color={identity.avatarColor}
        size={38}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-white">{identity.displayName}</div>
        <div className="text-xs text-emerald-400">Çevrimiçi</div>
      </div>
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
