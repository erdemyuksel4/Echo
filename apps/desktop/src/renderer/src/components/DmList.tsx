import React from 'react';
import { Inbox } from 'lucide-react';
import { directMessageItems } from '../services/menus/conversationMenus';
import { openDirectMessages } from '../services/menus/userMenu';
import { showInbox } from '../services/views';
import { useDmStore } from '../stores/useDmStore';
import { openMenu } from '../stores/useMenuStore';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';

export const DmList: React.FC = () => {
  const { threads, activePeer } = useDmStore();

  return (
    <div className="panel relative flex min-h-0 flex-col">
      <PanelDockStrip id="channels" />
      <div className="panel-header">
        <h1 className="panel-title">Mesajlar</h1>
      </div>

      <div className="min-h-0 flex-auto space-y-1 overflow-y-auto bg-panel p-3">
        <button
          data-pick
          onClick={showInbox}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
            !activePeer ? 'bg-card text-white' : 'text-fg-mute hover:bg-card hover:text-white'
          }`}
        >
          <Inbox className="h-[18px] w-[18px]" />
          <span>Gelen kutusu</span>
        </button>

        <div className="section-label px-3 pb-1 pt-4">Sohbetler</div>
        {threads.length === 0 ? (
          <p className="px-3 text-xs text-fg-mute">
            Henüz sohbetin yok. Bir grubun üye listesinden birine mesaj gönderebilirsin.
          </p>
        ) : (
          threads.map((thread) => (
            <button
              key={thread.peerId}
              data-pick
              onClick={() =>
                openDirectMessages({
                  peerId: thread.peerId,
                  peerName: thread.peerName,
                  peerColor: thread.peerColor,
                })
              }
              onContextMenu={(e) =>
                openMenu(e, thread.peerName, directMessageItems(thread.peerId, thread.peerName))
              }
              className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                activePeer?.peerId === thread.peerId
                  ? 'bg-card text-white'
                  : 'text-fg-mute hover:bg-card hover:text-white'
              }`}
            >
              <Avatar
                id={thread.peerId}
                name={thread.peerName}
                color={thread.peerColor}
                size={30}
              />
              <UserName userId={thread.peerId} className="min-w-0 flex-1 truncate">
                {thread.peerName}
              </UserName>
              {thread.unreadCount > 0 && <span className="count-badge">{thread.unreadCount}</span>}
            </button>
          ))
        )}
      </div>
    </div>
  );
};
