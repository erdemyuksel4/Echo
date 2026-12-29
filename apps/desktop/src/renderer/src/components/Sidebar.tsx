import React, { useState } from 'react';
import { Inbox, Plus } from 'lucide-react';
import { useHostWindow } from '../hooks/useHostWindow';
import { useElementWidth, useIsCompact } from '../hooks/usePanelForm';
import { directMessageItems, groupItems } from '../services/menus/conversationMenus';
import { openDirectMessages } from '../services/menus/userMenu';
import { selectGroup, showInbox } from '../services/views';
import { useChatStore } from '../stores/useChatStore';
import { useDmStore } from '../stores/useDmStore';
import { echoMenuItems } from '../services/menus/fallbackMenu';
import { openDialog } from '../stores/useDialogStore';
import { useGroupPhotoStore } from '../stores/useGroupPhotoStore';
import { openMenu } from '../stores/useMenuStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useIsPanelDetached } from '../stores/usePanelWindowStore';
import { CompactPanel } from './panels/CompactPanel';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { Avatar } from './ui/Avatar';
import { EchoMark } from './ui/EchoMark';

const SQUARE = 'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors';

/** People with unread messages that are shown beside the groups; the inbox has them all. */
const MAX_UNREAD_PEOPLE = 5;

const UnreadCount: React.FC<{ count: number }> = ({ count }) => (
  <span className="absolute -bottom-1 -right-1 z-10 min-w-[20px] rounded-full border-2 border-panel bg-rose-500 px-1 text-center text-[11px] font-bold leading-4 text-white">
    {count > 99 ? '99+' : count}
  </span>
);

/** Two squares and the space around them; below this there is one column. */
const GRID_WIDTH = 136;

const FullSidebar: React.FC = () => {
  const hostWindow = useHostWindow();
  const isDetached = hostWindow !== window;
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const isWide = useElementWidth(panel) >= GRID_WIDTH;
  const { hotkey, isAppWindow } = useOverlayStore();
  const { groups, activeGroupId, groupSnapshots, unreadCounts } = useChatStore();
  const hasUnread = (groupId: string): boolean =>
    (groupSnapshots[groupId]?.channels ?? []).some((c) => unreadCounts[c.id]);
  const photos = useGroupPhotoStore((s) => s.photos);
  const isInboxShown = !useIsPanelDetached('inbox') && activeGroupId === null;

  const threads = useDmStore((s) => s.threads);
  const unreadThreads = threads.filter((t) => t.unreadCount > 0);
  const unreadMessages = unreadThreads.reduce((sum, t) => sum + t.unreadCount, 0);

  const inbox = (
    <button
      type="button"
      data-pick
      onClick={showInbox}
      className={`relative ${SQUARE} ${
        isInboxShown
          ? 'bg-accent text-white'
          : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
      }`}
      title="Gelen kutusu (3)"
    >
      <Inbox className="h-6 w-6" />
      {unreadMessages > 0 && <UnreadCount count={unreadMessages} />}
    </button>
  );

  const groupButtons = (
    <>
      {unreadThreads
        .slice(0, MAX_UNREAD_PEOPLE)
        .map(({ peerId, peerName, peerColor, unreadCount }) => (
          <button
            key={peerId}
            type="button"
            data-pick
            onClick={() => openDirectMessages({ peerId, peerName, peerColor })}
            onContextMenu={(e) => openMenu(e, peerName, directMessageItems(peerId, peerName))}
            className="relative shrink-0 rounded-full transition-transform hover:scale-105"
            title={peerName}
            aria-label={`${peerName}, ${unreadCount} okunmamış özel mesaj`}
          >
            <Avatar id={peerId} name={peerName} color={peerColor} size={48} />
            <UnreadCount count={unreadCount} />
          </button>
        ))}
      {groups.map((group) => (
        <button
          key={group.id}
          type="button"
          data-pick
          onClick={() => selectGroup(group.id)}
          onContextMenu={(e) => openMenu(e, group.name, groupItems(group, hostWindow))}
          className={`relative h-12 w-12 shrink-0 rounded-[15px] transition-transform hover:scale-105 ${
            activeGroupId === group.id ? 'ring-[3px] ring-white' : ''
          }`}
          title={group.name}
          aria-label={hasUnread(group.id) ? `${group.name}, okunmamış mesaj var` : group.name}
        >
          {hasUnread(group.id) && (
            <span className="absolute -right-0.5 -top-0.5 z-10 h-3.5 w-3.5 rounded-full border-2 border-ink bg-rose-500" />
          )}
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
        data-pick
        onClick={() => openDialog({ type: 'addGroup' })}
        className={`${SQUARE} bg-card text-emerald-400 hover:bg-raised`}
        title="Grup Ekle veya Katıl"
      >
        <Plus className="h-6 w-6" />
      </button>
    </>
  );

  const echoMark = (
    <button
      type="button"
      className={`${SQUARE} bg-card hover:bg-raised`}
      aria-label={isAppWindow ? "Echo'yu küçült" : "Echo'yu kapat"}
      title={`${isAppWindow ? 'Küçült' : 'Kapat'} (${hotkey})`}
      onClick={() => void window.echoApi.overlay.close()}
      onContextMenu={(e) => openMenu(e, 'Echo', echoMenuItems())}
    >
      <EchoMark className="w-10" />
    </button>
  );

  // Rows are read from left to right, as many squares wide as the shape of the panel allows.
  if (isDetached || isWide) {
    return (
      <div ref={setPanel} className="panel relative flex max-h-full select-none flex-col">
        <PanelDockStrip id="servers" />
        <div
          className={`grid min-h-0 flex-auto grid-cols-[repeat(auto-fit,48px)] content-start justify-center gap-3 overflow-y-auto px-4 pb-4 ${
            isDetached ? 'pt-8' : 'pt-5'
          }`}
        >
          {inbox}
          {groupButtons}
          {!isDetached && echoMark}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={setPanel}
      className="panel relative flex max-h-full w-[76px] shrink-0 select-none flex-col items-center gap-3 pb-3.5 pt-5"
    >
      <PanelDockStrip id="servers" />
      {inbox}
      <div className="flex min-h-0 w-full flex-auto flex-col items-center gap-3 overflow-y-auto overflow-x-hidden py-1">
        {groupButtons}
      </div>
      {echoMark}
    </div>
  );
};

/** Only the Echo sign; a click opens all groups beside it. */
const CompactSidebar: React.FC = () => {
  const unreadMessages = useDmStore((s) => s.threads.reduce((sum, t) => sum + t.unreadCount, 0));
  const unreadCounts = useChatStore((s) => s.unreadCounts);
  const hasUnread = Object.values(unreadCounts).some((count) => count > 0);
  return (
    <CompactPanel
      id="servers"
      label="Gruplarını göster"
      icon={
        <>
          <EchoMark className="w-10" />
          {unreadMessages > 0 ? (
            <UnreadCount count={unreadMessages} />
          ) : (
            hasUnread && (
              <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-ink bg-rose-500" />
            )
          )}
        </>
      }
      full={<FullSidebar />}
    />
  );
};

export const Sidebar: React.FC = () =>
  useIsCompact('servers') ? <CompactSidebar /> : <FullSidebar />;
