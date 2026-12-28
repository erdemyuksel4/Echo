import React from 'react';
import { Inbox, Plus, X } from 'lucide-react';
import { useHostWindow } from '../hooks/useHostWindow';
import { groupItems } from '../services/menus/conversationMenus';
import { selectGroup, showInbox } from '../services/views';
import { useChatStore } from '../stores/useChatStore';
import { openDialog } from '../stores/useDialogStore';
import { useGroupPhotoStore } from '../stores/useGroupPhotoStore';
import { openMenu } from '../stores/useMenuStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useIsPanelDetached } from '../stores/usePanelWindowStore';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { Avatar } from './ui/Avatar';

const SQUARE = 'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors';

export const Sidebar: React.FC = () => {
  const hostWindow = useHostWindow();
  const isDetached = hostWindow !== window;
  const hotkey = useOverlayStore((s) => s.hotkey);
  const { groups, activeGroupId } = useChatStore();
  const photos = useGroupPhotoStore((s) => s.photos);
  const isInboxShown = !useIsPanelDetached('inbox') && activeGroupId === null;

  const inbox = (
    <button
      type="button"
      onClick={showInbox}
      className={`${SQUARE} ${
        isInboxShown
          ? 'bg-accent text-white'
          : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
      }`}
      title="Gelen kutusu (3)"
    >
      <Inbox className="h-6 w-6" />
    </button>
  );

  const groupButtons = (
    <>
      {groups.map((group) => (
        <button
          key={group.id}
          type="button"
          onClick={() => selectGroup(group.id)}
          onContextMenu={(e) => openMenu(e, group.name, groupItems(group, hostWindow))}
          className={`h-12 w-12 shrink-0 rounded-[15px] transition-transform hover:scale-105 ${
            activeGroupId === group.id ? 'ring-[3px] ring-white' : ''
          }`}
          title={group.name}
          aria-label={group.name}
        >
          <Avatar
            id={group.id}
            name={group.name}
            size={48}
            shape="squircle"
            image={photos[group.id]?.image}
          />
        </button>
      ))}
      <button
        type="button"
        onClick={() => openDialog({ type: 'addGroup' })}
        className={`${SQUARE} bg-card text-emerald-400 hover:bg-raised`}
        title="Grup Ekle veya Katıl"
      >
        <Plus className="h-6 w-6" />
      </button>
    </>
  );

  if (isDetached) {
    return (
      <div className="panel relative select-none">
        <PanelDockStrip id="servers" />
        <div className="flex h-full flex-wrap content-start gap-3 overflow-y-auto p-4 pt-8">
          {inbox}
          {groupButtons}
        </div>
      </div>
    );
  }

  return (
    <div className="panel relative flex max-h-full w-[76px] shrink-0 select-none flex-col items-center gap-3 pb-3.5 pt-5">
      <PanelDockStrip id="servers" />
      {inbox}
      <div className="flex min-h-0 w-full flex-auto flex-col items-center gap-3 overflow-y-auto overflow-x-hidden py-1">
        {groupButtons}
      </div>
      <button
        type="button"
        className="icon-button"
        title={`Kapat (${hotkey})`}
        onClick={() => void window.echoApi.overlay.close()}
      >
        <X className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
};
