import React, { useEffect, useRef } from 'react';
import { FolderDown } from 'lucide-react';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useOutsideClose } from '../../hooks/useOutsideClose';
import { useFileStore, type DownloadStatus } from '../../stores/useFileStore';
import { setTransferPanel, useTransferPanelStore } from '../../stores/useTransferPanelStore';
import { TransferList } from './TransferList';

const ACTIVE: DownloadStatus[] = ['asking', 'pending', 'busy', 'connecting', 'running'];

/** Lies over the corner of the window, so that no number of files moves the other panels. */
export const TransferPanel: React.FC = () => {
  const mode = useTransferPanelStore((s) => s.mode);
  const waiting = useFileStore((s) => s.requests.length);
  const sending = useFileStore((s) => s.uploads.length);
  const receiving = useFileStore(
    (s) => Object.values(s.statuses).filter((status) => ACTIVE.includes(status)).length,
  );

  const panelRef = useRef<HTMLElement | null>(null);
  const close = (): void => setTransferPanel('closed');
  useEscapeClose(mode !== 'closed', close);
  useOutsideClose(panelRef, mode !== 'closed', close, '[data-opens-files]');

  useEffect(() => {
    if (mode === 'auto' && waiting === 0) setTransferPanel('closed');
  }, [mode, waiting]);

  if (mode === 'closed') {
    const parts = [
      waiting > 0 && `${waiting} istek`,
      receiving > 0 && `${receiving} iniyor`,
      sending > 0 && `${sending} gönderiliyor`,
    ].filter(Boolean);
    if (parts.length === 0) return null;
    return (
      <button
        type="button"
        data-transfer-pill
        title="Dosyaları göster"
        onClick={() => setTransferPanel('open')}
        className={`fixed bottom-16 right-4 z-40 flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold text-white shadow-panel ${
          waiting > 0 ? 'bg-accent' : 'bg-ink'
        }`}
      >
        <FolderDown className="h-4 w-4" />
        {parts.join(' · ')}
      </button>
    );
  }

  return (
    <aside
      ref={panelRef}
      aria-label="Dosyalar"
      className="panel fixed bottom-16 right-4 z-40 flex max-h-[65vh] w-[380px] max-w-[calc(100vw-2rem)] flex-col shadow-panel"
    >
      <div className="panel-header">
        <h2 className="panel-title">Dosyalar</h2>
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto p-4">
        <TransferList />
      </div>
    </aside>
  );
};
