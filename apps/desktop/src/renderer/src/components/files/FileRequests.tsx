import React from 'react';
import { FileUp } from 'lucide-react';
import { decide } from '../../services/files/sharing';
import { formatBytes } from '../../services/files/fileText';
import { memberNameIn } from '../../stores/useChatStore';
import { useFileStore } from '../../stores/useFileStore';

/** Somebody wants one of our files; nothing is sent before we agree. */
export const FileRequests: React.FC = () => {
  const { requests, shares } = useFileStore();
  return requests.map((request) => {
    const share = shares[request.id];
    if (!share) return null;
    return (
      <div
        key={`${request.id}:${request.peerId}`}
        role="alertdialog"
        aria-label="Dosya isteği"
        className="panel flex max-w-2xl shrink-0 items-center gap-4 self-center px-5 py-3"
      >
        <FileUp className="h-5 w-5 shrink-0 text-accent-soft" />
        <p className="min-w-0 break-words text-xs text-fg-soft">
          <strong className="text-white">{memberNameIn(share.groupId, request.peerId)}</strong>{' '}
          dosyanı indirmek istiyor: {share.name} ({formatBytes(share.size)})
        </p>
        <button
          type="button"
          className="pill-quiet shrink-0"
          onClick={() => void decide(request, 'denied')}
        >
          Reddet
        </button>
        <button
          type="button"
          className="pill-primary shrink-0"
          onClick={() => void decide(request, 'accepted')}
        >
          Kabul et
        </button>
      </div>
    );
  });
};
