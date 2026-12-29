import React from 'react';
import { ShieldCheck, Check } from 'lucide-react';
import type { DmThread } from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useDmStore } from '../stores/useDmStore';
import { openMenu } from '../stores/useMenuStore';
import { directMessageItems } from '../services/menus/conversationMenus';
import { openDirectMessages } from '../services/menus/userMenu';
import { PanelDockStrip } from './panels/PanelDockStrip';
import { TransferButton } from './files/TransferButton';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';
import { dmWebSocketService } from '../services/dmWebsocket';
import { quoteText } from '../services/messageText';

const RECENT_LIMIT = 6;

function formatWhen(timestamp: number): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return `Bugün ${time}`;
  return `${date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${time}`;
}

const ThreadCard: React.FC<{ thread: DmThread }> = ({ thread }) => {
  const isUnread = thread.unreadCount > 0;

  return (
    <div
      onContextMenu={(e) =>
        openMenu(e, thread.peerName, directMessageItems(thread.peerId, thread.peerName))
      }
      className="flex items-center rounded-2xl bg-card transition-colors hover:bg-raised"
    >
      <button
        type="button"
        onClick={() =>
          openDirectMessages({
            peerId: thread.peerId,
            peerName: thread.peerName,
            peerColor: thread.peerColor,
          })
        }
        className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl p-4 text-left"
      >
        <Avatar id={thread.peerId} name={thread.peerName} color={thread.peerColor} size={42} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <UserName userId={thread.peerId} className="truncate text-sm font-semibold">
              {thread.peerName}
            </UserName>
            <span className="shrink-0 text-xs text-fg-mute">
              {formatWhen(thread.lastMessageAt)}
            </span>
          </span>
          <span className={`block truncate text-xs ${isUnread ? 'text-fg' : 'text-fg-mute'}`}>
            {quoteText(thread.lastMessagePreview) || 'Mesaj yok'}
          </span>
        </span>
        {isUnread && <span className="count-badge">{thread.unreadCount}</span>}
      </button>
      {isUnread && (
        <button
          type="button"
          title="Okundu say"
          aria-label={`${thread.peerName} mesajlarını okundu say`}
          onClick={() => dmWebSocketService.dismissUnread(thread.peerId)}
          className="mr-4 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-fg-soft transition-colors hover:text-white"
        >
          <Check className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};

export const DirectMessagesView: React.FC = () => {
  const { identity } = useAuthStore();
  const { threads } = useDmStore();

  const unread = threads.filter((t) => t.unreadCount > 0);
  const recent = threads.filter((t) => t.unreadCount === 0).slice(0, RECENT_LIMIT);

  return (
    <div className="panel relative flex max-h-full min-w-0 max-w-2xl flex-1 select-none flex-col">
      <PanelDockStrip id="inbox" />
      <div className="panel-header">
        <h1 className="panel-title">Gelen kutusu</h1>
        <div className="flex items-center gap-2">
          {unread.length > 0 && (
            <button
              type="button"
              className="pill-quiet"
              onClick={() => unread.forEach((t) => dmWebSocketService.dismissUnread(t.peerId))}
            >
              Tümünü temizle
            </button>
          )}
          <TransferButton />
        </div>
      </div>

      <div className="min-h-0 flex-auto overflow-y-auto bg-panel p-4">
        <div className="space-y-3">
          {unread.length === 0 && (
            <div className="px-1 py-6">
              <h2 className="text-lg font-semibold text-white">
                Merhaba {identity?.displayName}, okunmamış mesajın yok
              </h2>
              <p className="mt-1 text-xs text-fg-mute">
                Yeni özel mesajlar burada toplanır. Birine yazmak için grubundaki üye listesini
                kullan.
              </p>
            </div>
          )}
          {unread.map((thread) => (
            <ThreadCard key={thread.peerId} thread={thread} />
          ))}

          {recent.length > 0 && (
            <>
              <div className="section-label px-1 pt-4">Son görüşülenler</div>
              {recent.map((thread) => (
                <ThreadCard key={thread.peerId} thread={thread} />
              ))}
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 pb-4 text-xs text-fg-mute">
        <ShieldCheck className="h-4 w-4 text-emerald-400" />
        Mesajlar cihazındaki kimlikle doğrulanır
      </div>
    </div>
  );
};
