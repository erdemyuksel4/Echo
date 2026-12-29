import React from 'react';
import { decide } from '../../services/files/sharing';
import { formatBytes } from '../../services/files/fileText';
import { memberNameIn, useChatStore } from '../../stores/useChatStore';
import { useFileStore } from '../../stores/useFileStore';

/** People who want files of ours; nothing is sent before we agree. */
export const RequestList: React.FC = () => {
  const { requests, shares } = useFileStore();
  const activeGroupId = useChatStore((s) => s.activeGroupId);
  const groups = useChatStore((s) => s.groups);
  const groupName = (id: string): string => {
    const name = groups.find((g) => g.id === id)?.name;
    return name ? ` · ${name}` : '';
  };
  const open = requests.filter((r) => shares[r.id]);
  if (open.length === 0) return null;
  const answerAll = (grant: 'accepted' | 'denied'): void => {
    for (const request of open) void decide(request, grant);
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="section-label flex-1">İstekler</h3>
        {open.length > 1 && (
          <>
            <button type="button" className="pill-quiet" onClick={() => answerAll('denied')}>
              Hepsini reddet
            </button>
            <button type="button" className="pill-primary" onClick={() => answerAll('accepted')}>
              Hepsini kabul et
            </button>
          </>
        )}
      </div>
      {open.map((request) => {
        const share = shares[request.id]!;
        return (
          <div
            key={`${request.id}:${request.peerId}`}
            role="group"
            aria-label="Dosya isteği"
            className="flex items-center gap-2 rounded-xl bg-accent/20 p-3 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-white" title={share.name}>
                {share.name}
              </p>
              <p className="truncate text-fg-soft">
                {memberNameIn(share.groupId, request.peerId)} istiyor · {formatBytes(share.size)}
                {share.groupId !== activeGroupId && groupName(share.groupId)}
              </p>
            </div>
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
      })}
    </section>
  );
};
