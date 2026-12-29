import React from 'react';
import { Download, FileText } from 'lucide-react';
import { downloadKey, type Attachment } from '@echo/shared';
import { startDownload } from '../../services/files/downloading';
import { formatBytes } from '../../services/files/fileText';
import { wsService } from '../../services/websocket';
import { useFileStore } from '../../stores/useFileStore';
import { DownloadLine } from './DownloadLine';
import { ShareLine } from './ShareLine';

interface Props {
  attachment: Attachment;
  channelId: string;
  authorId: string;
  isAuthor: boolean;
}

/** A file that goes straight from one computer to the other. */
export const FileCard: React.FC<Props> = ({ attachment, channelId, authorId, isAuthor }) => {
  const id = attachment.p2pOffer?.fileHash ?? '';
  const share = useFileStore((s) => (isAuthor ? s.shares[id] : undefined));
  const download = useFileStore((s) => s.downloads[downloadKey({ id, peerId: authorId })]);
  const groupId = wsService.groupOf(channelId);
  // Files from before 0.1.86 were only there until their owner closed Echo.
  const isAvailable = !isAuthor && attachment.p2pOffer?.isResumable === true && groupId;

  return (
    <div
      data-file={attachment.name}
      className="flex w-full max-w-sm flex-col gap-2.5 rounded-xl border border-line bg-ink p-3"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent-soft">
          <FileText className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-white" title={attachment.name}>
            {attachment.name}
          </p>
          <p className="text-[11px] text-fg-mute">{formatBytes(attachment.size)}</p>
        </div>
        {!download && isAvailable && (
          <button
            type="button"
            className="pill-primary shrink-0"
            title="Dosyayı iste ve indir"
            onClick={() =>
              void startDownload({
                id,
                groupId,
                peerId: authorId,
                name: attachment.name,
                size: attachment.size,
              })
            }
          >
            <Download className="h-3.5 w-3.5" />
            İndir
          </button>
        )}
        {!download && !isAvailable && !share && (
          <span className="shrink-0 text-[11px] text-fg-mute">Artık paylaşılmıyor</span>
        )}
      </div>
      {download && <DownloadLine download={download} />}
      {share && <ShareLine share={share} />}
    </div>
  );
};
