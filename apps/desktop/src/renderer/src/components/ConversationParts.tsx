import React from 'react';
import { ArrowDown } from 'lucide-react';
import { MAX_MESSAGE_LENGTH } from '@echo/shared';
import { formatDay } from '../services/messageDates';
import { serverNow } from '../services/serverClock';

export const DayLine: React.FC<{ time: number }> = ({ time }) => (
  <div role="separator" className="flex items-center gap-3 py-1" data-day>
    <span className="h-px flex-1 bg-line" />
    <span className="select-none text-[11px] font-semibold text-fg-mute">
      {formatDay(time, serverNow())}
    </span>
    <span className="h-px flex-1 bg-line" />
  </div>
);

export const NewMessagesLine: React.FC = () => (
  <div role="separator" className="flex items-center gap-2 py-1" data-new-messages>
    <span className="h-px flex-1 bg-rose-500" />
    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white">
      Yeni mesajlar
    </span>
  </div>
);

interface OlderMessagesProps {
  isLoading: boolean;
  isListEmpty: boolean;
  onLoad: () => void;
}

export const OlderMessages: React.FC<OlderMessagesProps> = ({ isLoading, isListEmpty, onLoad }) => (
  <div className="flex flex-col items-center gap-2 py-2 text-xs text-fg-mute">
    {isListEmpty && <span>Son 2 günde mesaj yok.</span>}
    <button type="button" onClick={onLoad} disabled={isLoading} className="pill-quiet">
      {isLoading ? 'Yükleniyor…' : 'Daha eski mesajları göster'}
    </button>
  </div>
);

const SHOW_COUNTER_FROM = MAX_MESSAGE_LENGTH - 200;

/** How much room is left, shown shortly before a message gets too long. */
export const LengthCounter: React.FC<{ text: string }> = ({ text }) => {
  const { length } = text.trim();
  if (length < SHOW_COUNTER_FROM) return null;
  const isTooLong = length > MAX_MESSAGE_LENGTH;
  return (
    <p
      role="status"
      className={`px-3 pb-1 text-right text-[12px] ${isTooLong ? 'text-rose-400' : 'text-fg-mute'}`}
    >
      {isTooLong && 'Mesaj çok uzun, kısaltman gerekiyor. '}
      {length} / {MAX_MESSAGE_LENGTH}
    </p>
  );
};

export const isTooLong = (text: string): boolean => text.trim().length > MAX_MESSAGE_LENGTH;

/** Stands where the text box would be when we may not write. */
export const WriteBlock: React.FC<{ text: string }> = ({ text }) => (
  <p data-write-block className="rounded-full bg-ink px-5 py-3 text-sm text-fg-mute">
    {text}
  </p>
);

/** Over the lower edge of the messages while somebody reads further up. */
export const JumpToLatest: React.FC<{ newerCount: number | null; onJump: () => void }> = ({
  newerCount,
  onJump,
}) => {
  if (newerCount === null) return null;
  return (
    <div className="relative z-10 h-0">
      <button
        type="button"
        data-jump-to-latest
        title="En yeni mesaja in"
        onClick={onJump}
        className={`${newerCount > 0 ? 'pill-primary' : 'pill-quiet !bg-ink hover:!bg-raised'} absolute bottom-3 right-5 shadow-panel`}
      >
        <ArrowDown className="h-4 w-4" />
        <span>{newerCount > 0 ? `${newerCount} yeni mesaj` : 'En yeni mesaja in'}</span>
      </button>
    </div>
  );
};
