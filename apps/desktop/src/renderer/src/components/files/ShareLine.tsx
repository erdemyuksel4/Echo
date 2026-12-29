import React from 'react';
import { Check, X } from 'lucide-react';
import type { SharedFile } from '@echo/shared';
import { decide, unshareFile } from '../../services/files/sharing';
import { memberNameIn } from '../../stores/useChatStore';
import { useFileStore } from '../../stores/useFileStore';

/** Who has or wants one of our own files. */
export const ShareLine: React.FC<{ share: SharedFile }> = ({ share }) => {
  const requests = useFileStore((s) => s.requests);
  const uploads = useFileStore((s) => s.uploads);
  const waiting = requests.filter((r) => r.id === share.id).map((r) => r.peerId);
  const people = [...new Set([...waiting, ...Object.keys(share.grants)])];

  return (
    <div className="space-y-1.5 text-xs">
      {people.map((peerId) => {
        const request = { id: share.id, peerId };
        const upload = uploads.find((u) => u.id === share.id && u.peerId === peerId);
        const isWaiting = waiting.includes(peerId);
        const isAccepted = share.grants[peerId] === 'accepted';
        return (
          <div key={peerId} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-fg-soft">
              {memberNameIn(share.groupId, peerId)}
            </span>
            <span className="shrink-0 text-[11px] text-fg-mute">
              {isWaiting
                ? 'İndirmek istiyor'
                : upload
                  ? `Gönderiliyor %${upload.percent}`
                  : isAccepted
                    ? 'İndirebilir'
                    : 'Reddedildi'}
            </span>
            {!isAccepted && (
              <button
                type="button"
                className="icon-button shrink-0 hover:text-emerald-400"
                title="İndirmesine izin ver"
                onClick={() => void decide(request, 'accepted')}
              >
                <Check className="h-4 w-4" />
              </button>
            )}
            {(isWaiting || isAccepted) && (
              <button
                type="button"
                className="icon-button shrink-0 hover:text-rose-400"
                title={isWaiting ? 'Reddet' : 'Bu kişiye göndermeyi iptal et'}
                onClick={() => void decide(request, 'denied')}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      })}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-fg-mute">
          {people.length === 0 ? 'Paylaşılıyor, henüz isteyen yok' : ''}
        </span>
        <button type="button" className="pill-quiet" onClick={() => void unshareFile(share.id)}>
          Paylaşmayı bırak
        </button>
      </div>
    </div>
  );
};
