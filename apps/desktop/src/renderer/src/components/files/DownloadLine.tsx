import React from 'react';
import { FolderOpen, Pause, Play, Trash2 } from 'lucide-react';
import { downloadKey, type Download } from '@echo/shared';
import {
  cancelDownload,
  pauseDownload,
  percentOf,
  startDownload,
} from '../../services/files/downloading';
import { describeDownload } from '../../services/files/fileText';
import { useFileStore } from '../../stores/useFileStore';
import { showToast } from '../../stores/useMenuStore';

async function showInFolder(download: Download): Promise<void> {
  const isThere = await window.echoApi.files.show(downloadKey(download));
  if (!isThere) showToast('Dosya artık indirdiğin yerde değil.');
}

/** How far a download is, and what can be done with it. */
export const DownloadLine: React.FC<{ download: Download }> = ({ download }) => {
  const key = downloadKey(download);
  const status = useFileStore((s) => s.statuses[key]);
  const speed = useFileStore((s) => s.speeds[key]);

  if (download.isDone) {
    return (
      <div className="flex items-center justify-between gap-2 text-xs text-emerald-400">
        İndirildi
        <button type="button" className="pill-quiet" onClick={() => void showInFolder(download)}>
          <FolderOpen className="h-3.5 w-3.5" />
          Klasörde göster
        </button>
      </div>
    );
  }

  return (
    <div data-download={status ?? 'paused'}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
        <div
          className="h-full rounded-full bg-accent-hi transition-[width]"
          style={{ width: `${percentOf(download)}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center gap-1">
        <p className="min-w-0 flex-1 text-[11px] text-fg-mute">
          {describeDownload(download, status, speed)}
        </p>
        {download.isPaused ? (
          <button
            type="button"
            className="icon-button shrink-0"
            title="İndirmeye devam et"
            onClick={() => void startDownload(download)}
          >
            <Play className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            className="icon-button shrink-0"
            title="İndirmeyi duraklat"
            onClick={() => void pauseDownload(key)}
          >
            <Pause className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          className="icon-button shrink-0 hover:text-rose-400"
          title="İndirmeyi iptal et ve yarım dosyayı sil"
          onClick={() => void cancelDownload(key)}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
