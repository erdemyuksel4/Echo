import React, { useState } from 'react';
import { BarChart3, ChevronDown, CornerDownRight } from 'lucide-react';
import { votersOf, type RunningPoll } from '@echo/shared';
import { usePollClock } from '../hooks/usePollClock';
import { formatTimeLeft } from '../services/pollTime';
import { useCan } from '../services/permissions';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useRunningPollStore } from '../stores/useRunningPollStore';
import { PollCard } from './PollCard';

const PinnedPoll: React.FC<{ pinned: RunningPoll; onShow: (messageId: string) => void }> = ({
  pinned: { channelId, messageId, authorId, poll },
  onShow,
}) => {
  const userId = useAuthStore((s) => s.identity?.userId ?? '');
  const canModerate = useCan(
    useChatStore((s) => s.activeGroupId),
    'manageMessages',
  );
  const [isOpen, setIsOpen] = useState(false);
  const now = usePollClock(poll.endsAt);
  if (now >= poll.endsAt) return null;
  const voters = votersOf(poll);

  return (
    <div data-pinned-poll={messageId} className="bg-card">
      <div className="flex items-center gap-1 px-2">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={`Sabit anket: ${poll.question}`}
          onClick={() => setIsOpen(!isOpen)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2.5 text-left"
        >
          <BarChart3 className="h-4 w-4 shrink-0 text-accent-soft" />
          <span className="min-w-0 truncate text-sm font-semibold text-white">{poll.question}</span>
          <span className="ml-auto shrink-0 text-xs text-fg-mute">
            {voters.has(userId) ? 'Oy verdin' : `${voters.size} kişi oy verdi`} ·{' '}
            {formatTimeLeft(poll.endsAt - now)}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-fg-mute transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          type="button"
          title="Ankete git"
          aria-label="Ankete git"
          onClick={() => onShow(messageId)}
          className="shrink-0 rounded-lg p-2 text-fg-mute hover:text-white"
        >
          <CornerDownRight className="h-4 w-4" />
        </button>
      </div>
      {isOpen && (
        <div className="max-h-72 overflow-y-auto px-4 pb-3">
          <PollCard
            poll={poll}
            channelId={channelId}
            messageId={messageId}
            canEnd={authorId === userId || canModerate}
          />
        </div>
      )}
    </div>
  );
};

/** Running polls stay under the title of their channel until their time is over. */
export const PinnedPolls: React.FC<{
  channelId: string;
  onShow: (messageId: string) => void;
}> = ({ channelId, onShow }) => {
  const polls = useRunningPollStore((s) => s.polls);
  const pinned = polls.filter((p) => p.channelId === channelId);
  if (pinned.length === 0) return null;
  return (
    <div className="max-h-[50%] shrink-0 overflow-y-auto">
      {pinned.map((p) => (
        <PinnedPoll key={p.messageId} pinned={p} onShow={onShow} />
      ))}
    </div>
  );
};
