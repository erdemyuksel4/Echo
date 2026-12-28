import React from 'react';
import { AlertCircle, Clock } from 'lucide-react';
import { dmWebSocketService } from '../services/dmWebsocket';
import { wsService } from '../services/websocket';
import { useOutboxStore } from '../stores/useOutboxStore';

interface Props {
  /** Channel or person. */
  conversationId: string;
  threadId?: string;
}

/** Messages the server has not confirmed yet, below the conversation they were written in. */
export const PendingMessages: React.FC<Props> = ({ conversationId, threadId }) => {
  const messages = useOutboxStore((s) => s.messages);
  const pending = messages.filter(
    (m) => m.conversationId === conversationId && m.threadId === (threadId ?? null),
  );
  return pending.map((message) => {
    const { id, content, attachments, note, groupId } = message;
    const hasFailed = message.status === 'failed';
    const outbox = groupId === null ? dmWebSocketService.outbox : wsService.outbox;
    return (
      <div
        key={id}
        data-pending={message.status}
        className={`rounded-2xl bg-card px-3.5 py-2.5 text-sm ${
          hasFailed ? 'ring-1 ring-inset ring-rose-500/60' : 'opacity-60'
        }`}
      >
        <p className="select-text whitespace-pre-wrap break-words text-fg">
          {content || attachments.map((a) => a.name).join(', ')}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-fg-mute">
          {hasFailed ? (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
              <span className="text-rose-400">Gönderilemedi. {note}</span>
              <button type="button" className="pill-quiet" onClick={() => outbox.retry(id)}>
                Tekrar dene
              </button>
              <button type="button" className="pill-quiet" onClick={() => outbox.discard(id)}>
                Sil
              </button>
            </>
          ) : (
            <>
              <Clock className="h-3.5 w-3.5" />
              <span>{note ?? 'Gönderiliyor…'}</span>
            </>
          )}
        </div>
      </div>
    );
  });
};
