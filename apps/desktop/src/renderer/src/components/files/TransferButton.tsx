import React from 'react';
import { FolderDown } from 'lucide-react';
import { hasRecentDownload } from '../../services/files/transferList';
import { useFileStore, type DownloadStatus } from '../../stores/useFileStore';
import {
  anchorTransferPanel,
  setTransferPanel,
  useTransferPanelStore,
} from '../../stores/useTransferPanelStore';

const ACTIVE: DownloadStatus[] = ['asking', 'pending', 'busy', 'connecting', 'running'];

/** In the corner of the chat, but only while files move or shortly after one was downloaded. */
export const TransferButton: React.FC = () => {
  const isOpen = useTransferPanelStore((s) => s.mode !== 'closed');
  const waiting = useFileStore((s) => s.requests.length);
  const sending = useFileStore((s) => s.uploads.length);
  const receiving = useFileStore(
    (s) => Object.values(s.statuses).filter((status) => ACTIVE.includes(status)).length,
  );
  const isRecent = useFileStore((s) => hasRecentDownload(Object.values(s.downloads), Date.now()));

  const parts = [
    waiting > 0 && `${waiting} istek`,
    receiving > 0 && `${receiving} iniyor`,
    sending > 0 && `${sending} gönderiliyor`,
  ].filter(Boolean);
  if (parts.length === 0 && !isRecent && !isOpen) return null;

  return (
    <button
      ref={anchorTransferPanel}
      type="button"
      title="Dosyalar"
      data-opens-files
      onClick={() => setTransferPanel('open')}
      className={
        parts.length === 0
          ? 'icon-button'
          : `${waiting > 0 ? 'pill-primary' : 'pill-quiet'} shrink-0 whitespace-nowrap`
      }
    >
      <FolderDown className="h-[18px] w-[18px]" />
      {parts.join(' · ')}
    </button>
  );
};
