import React from 'react';
import { FolderDown } from 'lucide-react';
import { hasRecentDownload, inGroup } from '../../services/files/transferList';
import { useChatStore } from '../../stores/useChatStore';
import { useFileStore, type DownloadStatus } from '../../stores/useFileStore';
import {
  anchorTransferPanel,
  setTransferPanel,
  useTransferPanelStore,
} from '../../stores/useTransferPanelStore';

const ACTIVE: DownloadStatus[] = ['asking', 'pending', 'busy', 'connecting', 'running'];

/**
 * In the corner of the chat, but only while files of this group move or shortly after one was
 * downloaded. Requests count from everywhere, because somebody waits for the answer.
 */
export const TransferButton: React.FC = () => {
  const isOpen = useTransferPanelStore((s) => s.mode !== 'closed');
  const waiting = useFileStore((s) => s.requests.length);
  const groupId = useChatStore((s) => s.activeGroupId);
  const sending = useFileStore(
    (s) => s.uploads.filter(({ id }) => s.shares[id]?.groupId === groupId).length,
  );
  const receiving = useFileStore(
    (s) =>
      Object.entries(s.statuses).filter(
        ([key, status]) => ACTIVE.includes(status) && s.downloads[key]?.groupId === groupId,
      ).length,
  );
  const isRecent = useFileStore((s) =>
    hasRecentDownload(inGroup(Object.values(s.downloads), groupId), Date.now()),
  );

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
