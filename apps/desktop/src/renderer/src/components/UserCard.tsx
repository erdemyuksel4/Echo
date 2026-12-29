import React from 'react';
import { ChevronDown, FolderDown, Settings } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { PRESENCE_LOOKS, usePresenceStore } from '../stores/usePresenceStore';
import { openMenu } from '../stores/useMenuStore';
import { presenceItems } from '../services/presence';
import { useOverlayStore } from '../stores/useOverlayStore';
import { setTransferPanel } from '../stores/useTransferPanelStore';
import { openProfile, openUserMenu } from '../services/menus/userMenu';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';

export const UserCard: React.FC = () => {
  const identity = useAuthStore((s) => s.identity);
  const openSettings = useOverlayStore((s) => s.openSettings);
  const look = PRESENCE_LOOKS[usePresenceStore((s) => s.mode)];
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
        className="shrink-0 rounded-full"
      >
        <Avatar
          id={identity.userId}
          name={identity.displayName}
          color={identity.avatarColor}
          size={38}
        />
      </button>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={(e) => openProfile(e, identity)}
          className="block max-w-full rounded text-left"
        >
          <UserName userId={identity.userId} className="block truncate text-sm font-semibold">
            {identity.displayName}
          </UserName>
        </button>
        <button
          type="button"
          title="Durumunu değiştir"
          onClick={(e) => openMenu(e, 'Durumun', presenceItems())}
          className={`flex items-center gap-1.5 rounded text-xs ${look.text}`}
        >
          <span className={`h-2 w-2 rounded-full ${look.dot}`} />
          {look.label}
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
      <button
        type="button"
        className="icon-button"
        title="Dosyalar"
        data-opens-files
        onClick={() => setTransferPanel('open')}
      >
        <FolderDown className="h-[18px] w-[18px]" />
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
