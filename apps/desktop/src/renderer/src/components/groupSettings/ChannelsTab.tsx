import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Hash, Pencil, Plus, Trash2, Volume2 } from 'lucide-react';
import { WsClientEvents, type Channel } from '@echo/shared';
import { wsService } from '../../services/websocket';
import { DeleteChannelDialog, RenameChannelDialog } from '../ChannelDialogs';

type Kind = Channel['type'];
const KINDS: { type: Kind; title: string; icon: typeof Hash }[] = [
  { type: 'text', title: 'Metin kanalları', icon: Hash },
  { type: 'voice', title: 'Ses kanalları', icon: Volume2 },
];

const AddChannel: React.FC<{ groupId: string }> = ({ groupId }) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<Kind>('text');
  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        wsService.createChannel(name, type, groupId);
        setName('');
      }}
    >
      {KINDS.map(({ type: kind, icon: Icon }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={type === kind}
          onClick={() => setType(kind)}
          className={type === kind ? 'pill-primary' : 'pill-quiet !bg-raised'}
        >
          <Icon className="h-4 w-4" />
          {kind === 'text' ? 'Metin' : 'Ses'}
        </button>
      ))}
      <input
        value={name}
        maxLength={50}
        aria-label="Yeni kanalın adı"
        placeholder="Yeni kanalın adı"
        onChange={(e) => setName(e.target.value)}
        className="h-9 min-w-[140px] flex-1 rounded-xl bg-ink px-3 text-sm text-white"
      />
      <button type="submit" className="pill-primary" disabled={!name.trim()}>
        <Plus className="h-4 w-4" />
        Ekle
      </button>
    </form>
  );
};

export const ChannelsTab: React.FC<{ groupId: string; channels: Channel[] }> = ({
  groupId,
  channels,
}) => {
  const [open, setOpen] = useState<{ action: 'rename' | 'delete'; channel: Channel } | null>(null);

  const move = (list: Channel[], from: number, to: number): void => {
    const ids = list.map((c) => c.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    const others = channels.filter((c) => !ids.includes(c.id)).map((c) => c.id);
    wsService.changeGroup(groupId, WsClientEvents.CHANNEL_ORDER, {
      channelIds: [...ids, ...others],
    });
  };

  return (
    <>
      <AddChannel groupId={groupId} />
      {KINDS.map(({ type, title, icon: Icon }) => {
        const list = channels.filter((c) => c.type === type);
        return (
          <section key={type} className="space-y-2">
            <h3 className="section-label">{title}</h3>
            {list.length === 0 && <p className="text-xs text-fg-mute">Henüz kanal yok.</p>}
            {list.map((channel, index) => (
              <div
                key={channel.id}
                data-channel-row={channel.name}
                className="flex items-center gap-1 rounded-xl border border-line bg-card py-1.5 pl-4 pr-2"
              >
                <Icon className="mr-2 h-4 w-4 shrink-0 text-fg-mute" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                  {channel.name}
                </span>
                <button
                  type="button"
                  className="icon-button disabled:opacity-30"
                  title="Yukarı taşı"
                  disabled={index === 0}
                  onClick={() => move(list, index, index - 1)}
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="icon-button disabled:opacity-30"
                  title="Aşağı taşı"
                  disabled={index === list.length - 1}
                  onClick={() => move(list, index, index + 1)}
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Yeniden adlandır"
                  onClick={() => setOpen({ action: 'rename', channel })}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="icon-button hover:!text-rose-400"
                  title="Kanalı sil"
                  onClick={() => setOpen({ action: 'delete', channel })}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </section>
        );
      })}
      {open?.action === 'rename' && (
        <RenameChannelDialog channel={open.channel} onClose={() => setOpen(null)} />
      )}
      {open?.action === 'delete' && (
        <DeleteChannelDialog channel={open.channel} onClose={() => setOpen(null)} />
      )}
    </>
  );
};
