import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ListX } from 'lucide-react';
import { cancelDownload } from '../../services/files/downloading';
import { formatBytes } from '../../services/files/fileText';
import { groupTransfers, inGroup, type Transfer } from '../../services/files/transferList';
import { formatClock } from '../../services/messageDates';
import { serverNow } from '../../services/serverClock';
import { memberNameIn, useChatStore } from '../../stores/useChatStore';
import { useFileStore } from '../../stores/useFileStore';
import { DownloadLine } from './DownloadLine';
import { RequestList } from './RequestList';
import { ShareLine } from './ShareLine';

type Filter = 'all' | Transfer['kind'];
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Hepsi' },
  { id: 'download', label: 'İndirdiklerin' },
  { id: 'share', label: 'Paylaştıkların' },
];

const TransferRow: React.FC<{ transfer: Transfer; showsGroup: boolean }> = ({
  transfer,
  showsGroup,
}) => {
  const isDownload = transfer.kind === 'download';
  const { name, size, groupId } = isDownload ? transfer.download : transfer.share;
  const group = useChatStore((s) => showsGroup && s.groups.find((g) => g.id === groupId)?.name);
  const Icon = isDownload ? ArrowDown : ArrowUp;
  const from = isDownload && memberNameIn(transfer.download.groupId, transfer.download.peerId);
  return (
    <div data-transfer={name} className="space-y-2 rounded-xl bg-card p-3">
      <div className="flex items-center gap-2.5 text-xs">
        <span
          title={isDownload ? 'İndirdiğin dosya' : 'Paylaştığın dosya'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            isDownload ? 'bg-emerald-500/20 text-emerald-400' : 'bg-accent/20 text-accent-soft'
          }`}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-white" title={name}>
            {name}
          </span>
          <span className="block truncate text-[11px] text-fg-mute">
            {[formatBytes(size), formatClock(transfer.time), from, group]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        {isDownload && transfer.download.isDone && (
          <button
            type="button"
            className="icon-button shrink-0"
            title="Listeden kaldır (dosya silinmez)"
            onClick={() => void cancelDownload(transfer.key)}
          >
            <ListX className="h-4 w-4" />
          </button>
        )}
      </div>
      {isDownload ? (
        <DownloadLine download={transfer.download} />
      ) : (
        <ShareLine share={transfer.share} />
      )}
    </div>
  );
};

/**
 * The files that went or go from one computer to the other, also when the message is gone: those of
 * one group, or all of them when no group is given.
 */
export const TransferList: React.FC<{ groupId?: string | null }> = ({ groupId }) => {
  const [filter, setFilter] = useState<Filter>('all');
  const downloads = useFileStore((s) => s.downloads);
  const shares = useFileStore((s) => s.shares);
  const uploads = useFileStore((s) => s.uploads);
  const sections = groupTransfers(
    filter === 'share' ? [] : inGroup(Object.values(downloads), groupId),
    filter === 'download' ? [] : inGroup(Object.values(shares), groupId),
    new Set(uploads.map((u) => u.id)),
    serverNow(),
  );

  // Files are shared in groups only.
  if (groupId === null) return <RequestList />;

  return (
    <div className="space-y-4">
      <RequestList />
      <div className="flex gap-1.5">
        {FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`${filter === id ? 'pill-primary' : 'pill-quiet'} !px-3 !py-1.5`}
          >
            {label}
          </button>
        ))}
      </div>
      {sections.length === 0 && (
        <p className="text-xs text-fg-mute">
          Burada henüz dosya yok. Paylaştığın dosya bilgisayarında kalır. İlk 5 dakika gruptaki
          herkes izinsiz indirebilir, sonra indirmek isteyen önce senden izin ister.
        </p>
      )}
      {sections.map(({ title, transfers }) => (
        <section key={title} className="space-y-2">
          <h3 className="section-label">{title}</h3>
          {transfers.map((transfer) => (
            <TransferRow
              key={transfer.key}
              transfer={transfer}
              showsGroup={groupId === undefined}
            />
          ))}
        </section>
      ))}
    </div>
  );
};
