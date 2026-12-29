import React, { useEffect, useState } from 'react';
import { formatCallTime } from '../services/callTime';
import { serverNow } from '../services/serverClock';
import { useVoiceStore } from '../stores/useVoiceStore';

/** How long people have been talking in a voice channel; an older server does not say. */
export const CallTime: React.FC<{ channelId: string; className?: string }> = ({
  channelId,
  className = '',
}) => {
  const startedAt = useVoiceStore((s) => s.callStarts[channelId]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  if (!startedAt) return null;
  return (
    <span
      data-call-time
      title="Konuşma süresi"
      className={`shrink-0 font-medium tabular-nums text-emerald-400 ${className}`}
    >
      {formatCallTime(serverNow() - startedAt)}
    </span>
  );
};
