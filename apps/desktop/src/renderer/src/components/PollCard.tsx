import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { votersOf, type Poll } from '@echo/shared';
import { formatTimeLeft } from '../services/pollTime';
import { serverNow } from '../services/serverClock';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { wsService } from '../services/websocket';

const REFRESH_MS = 15_000;

/** The time on the server, renewed while the poll is running. */
function usePollClock(endsAt: number): number {
  const [now, setNow] = useState(serverNow);
  const hasEnded = now >= endsAt;
  useEffect(() => {
    setNow(serverNow());
    if (hasEnded) return;
    const timer = setInterval(() => setNow(serverNow()), REFRESH_MS);
    // Votes stop counting at once, not with the next tick
    const last = setTimeout(
      () => setNow(serverNow()),
      Math.min(Math.max(0, endsAt - serverNow()) + 50, 2 ** 31 - 1),
    );
    return () => {
      clearInterval(timer);
      clearTimeout(last);
    };
  }, [endsAt, hasEnded]);
  return now;
}

interface Props {
  poll: Poll;
  channelId: string;
  messageId: string;
  isAuthor: boolean;
}

export const PollCard: React.FC<Props> = ({ poll, channelId, messageId, isAuthor }) => {
  const userId = useAuthStore((s) => s.identity?.userId ?? '');
  const members = useChatStore((s) => s.members);
  const [chosen, setChosen] = useState<number[]>([]);
  const [wantsResults, setWantsResults] = useState(false);
  const now = usePollClock(poll.endsAt);

  const hasEnded = now >= poll.endsAt;
  const own = poll.votes.flatMap((ids, answer) => (ids.includes(userId) ? [answer] : []));
  const hasVoted = own.length > 0;
  const showsResults = hasEnded || hasVoted || wantsResults;
  const total = votersOf(poll).size;
  const most = Math.max(...poll.votes.map((ids) => ids.length));

  const choose = (answer: number): void => {
    if (!poll.isMultiple) setChosen([answer]);
    else if (chosen.includes(answer)) setChosen(chosen.filter((a) => a !== answer));
    else setChosen([...chosen, answer]);
  };
  const nameOf = (id: string): string =>
    members.find((m) => m.userId === id)?.displayName ?? 'Ayrılan üye';

  return (
    <div
      role="group"
      aria-label={`Anket: ${poll.question}`}
      className="mt-1 w-full max-w-md rounded-2xl bg-ink p-4"
    >
      <p className="select-text break-words text-sm font-semibold text-white">{poll.question}</p>
      <p className="mb-3 mt-0.5 text-xs text-fg-mute">
        {hasEnded
          ? 'Anket bitti'
          : poll.isMultiple
            ? 'Bir veya daha fazla seçenek seç'
            : 'Bir seçenek seç'}
      </p>
      <div className="space-y-2">
        {poll.answers.map((answer, index) => {
          const voters = poll.votes[index] ?? [];
          const percent = total === 0 ? 0 : Math.round((voters.length / total) * 100);
          if (showsResults) {
            const isOwn = own.includes(index);
            const isWinner = hasEnded && voters.length > 0 && voters.length === most;
            return (
              <div
                key={index}
                data-answer={index}
                title={voters.map(nameOf).join(', ') || 'Oy yok'}
                className={`relative overflow-hidden rounded-xl bg-card px-3 py-2.5 text-sm ${
                  isWinner ? 'ring-2 ring-inset ring-emerald-500' : ''
                }`}
              >
                <div
                  className={`absolute inset-y-0 left-0 transition-[width] duration-300 ${
                    isOwn ? 'bg-accent' : 'bg-raised-hi'
                  }`}
                  style={{ width: `${percent}%` }}
                />
                <div className="relative flex items-center gap-2 text-white">
                  <span className="min-w-0 flex-1 break-words">{answer}</span>
                  {isOwn && <Check className="h-4 w-4 shrink-0" aria-label="Senin oyun" />}
                  <span className="shrink-0 text-xs font-semibold">
                    {voters.length} oy · %{percent}
                  </span>
                </div>
              </div>
            );
          }
          const isChosen = chosen.includes(index);
          return (
            <button
              key={index}
              type="button"
              data-answer={index}
              role={poll.isMultiple ? 'checkbox' : 'radio'}
              aria-checked={isChosen}
              onClick={() => choose(index)}
              className={`flex w-full items-center gap-2 rounded-xl bg-card px-3 py-2.5 text-left text-sm text-white hover:bg-raised ${
                isChosen ? 'ring-2 ring-inset ring-accent-hi' : ''
              }`}
            >
              <span className="min-w-0 flex-1 break-words">{answer}</span>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center border-2 ${
                  poll.isMultiple ? 'rounded' : 'rounded-full'
                } ${isChosen ? 'border-accent-hi bg-accent' : 'border-fg-mute'}`}
              >
                {isChosen && <Check className="h-3 w-3" />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-fg-mute">
        <span className="mr-auto">
          {total} kişi oy verdi{!hasEnded && ` · ${formatTimeLeft(poll.endsAt - now)}`}
        </span>
        {!hasEnded && isAuthor && (
          <button
            type="button"
            className="pill-quiet"
            onClick={() => wsService.endPoll(channelId, messageId)}
          >
            Bitir
          </button>
        )}
        {!hasEnded && hasVoted && (
          <button
            type="button"
            className="pill-quiet"
            onClick={() => {
              setChosen([]);
              setWantsResults(false);
              wsService.votePoll(channelId, messageId, []);
            }}
          >
            Oyumu geri al
          </button>
        )}
        {!hasEnded && !hasVoted && (
          <>
            <button
              type="button"
              className="pill-quiet"
              onClick={() => setWantsResults(!wantsResults)}
            >
              {wantsResults ? 'Oy ver' : 'Sonuçlar'}
            </button>
            {!wantsResults && (
              <button
                type="button"
                className="pill-primary"
                disabled={chosen.length === 0}
                onClick={() => wsService.votePoll(channelId, messageId, chosen)}
              >
                Oy ver
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
