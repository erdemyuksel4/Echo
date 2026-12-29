import React from 'react';
import { downloadKey } from '@echo/shared';
import { formatBytes } from '../../services/files/fileText';
import { useFileStore } from '../../stores/useFileStore';
import { DownloadLine } from './DownloadLine';
import { ShareLine } from './ShareLine';

const Row: React.FC<{ name: string; size: number; children: React.ReactNode }> = ({
  name,
  size,
  children,
}) => (
  <div className="space-y-2 rounded-xl bg-card p-3">
    <p className="flex gap-2 text-xs">
      <span className="min-w-0 flex-1 truncate font-semibold text-white" title={name}>
        {name}
      </span>
      <span className="shrink-0 text-fg-mute">{formatBytes(size)}</span>
    </p>
    {children}
  </div>
);

/** Everything that is unfinished or still shared, also when its message is long gone. */
export const FileSettings: React.FC = () => {
  const downloads = useFileStore((s) => s.downloads);
  const shares = useFileStore((s) => s.shares);
  const unfinished = Object.values(downloads).filter((d) => !d.isDone);
  const shared = Object.values(shares).sort((a, b) => b.sharedAt - a.sharedAt);

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="section-label">Yarım kalan indirmeler</h3>
        {unfinished.length === 0 && <p className="text-xs text-fg-mute">Yarım kalan dosya yok.</p>}
        {unfinished.map((download) => (
          <Row key={downloadKey(download)} name={download.name} size={download.size}>
            <DownloadLine download={download} />
          </Row>
        ))}
      </section>
      <section className="space-y-2">
        <h3 className="section-label">Paylaştığın dosyalar</h3>
        <p className="text-xs text-fg-mute">
          Dosya bilgisayarında kalır. İndirecek kişi önce senden izin ister, Echo açıkken
          gönderilir.
        </p>
        {shared.map((share) => (
          <Row key={share.id} name={share.name} size={share.size}>
            <ShareLine share={share} />
          </Row>
        ))}
      </section>
    </div>
  );
};
