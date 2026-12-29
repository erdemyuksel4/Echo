import React, { useState } from 'react';
import { BarChart3, ImagePlay, Search, Smile, Type, type LucideIcon } from 'lucide-react';
import type { GiphyItem } from '@echo/shared';
import { readRecentEmojis } from '../services/emojis';
import { EmojiList } from './EmojiPicker';
import { FormatList } from './FormatMenu';
import { GifList } from './GifList';
import { PollForm } from './PollForm';

type Tab = 'emoji' | 'gif' | 'format' | 'poll';
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'emoji', label: 'Emoji', icon: Smile },
  { id: 'gif', label: 'GIF', icon: ImagePlay },
  { id: 'format', label: 'Yazı biçimi', icon: Type },
  { id: 'poll', label: 'Anket', icon: BarChart3 },
];

interface Props {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (text: string) => void;
  onToggle?: (isOpen: boolean) => void;
  /** Where a poll goes; without a channel there are no polls. */
  pollChannelId?: string;
  /** Where GIFs are shown as pictures. */
  onGif?: (gif: GiphyItem) => void;
}

/** Emojis, GIFs, text formats and polls behind one button of a message field. */
export const MessageTools: React.FC<Props> = ({
  inputRef,
  onChange,
  onToggle,
  pollChannelId,
  onGif,
}) => {
  // One search for both, so that a word can be tried as an emoji and as a GIF.
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[] | null>(null);
  const [tab, setTab] = useState<Tab>('emoji');
  const isOpen = recent !== null;
  const setOpen = (open: boolean): void => {
    setRecent(open ? readRecentEmojis() : null);
    setTab('emoji');
    setQuery('');
    onToggle?.(open);
  };
  const tabs = TABS.filter(({ id }) => (id !== 'poll' || pollChannelId) && (id !== 'gif' || onGif));

  return (
    <div
      className="shrink-0"
      onBlur={(e) => {
        // A half-written poll is not thrown away by a click beside it.
        if (isOpen && tab !== 'poll' && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !isOpen) return;
        e.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }}
    >
      <button
        type="button"
        title="Emoji, GIF, yazı biçimi ve anket"
        aria-label="Emoji, GIF, yazı biçimi ve anket"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className={`icon-button ${isOpen ? '!bg-accent text-white' : '!bg-transparent hover:!bg-raised'}`}
      >
        <Smile className="h-4 w-4" />
      </button>
      {isOpen && (
        <div
          role="dialog"
          aria-label="Mesaj araçları"
          tabIndex={-1}
          className="absolute bottom-full right-0 z-30 mb-3 flex h-[400px] w-[384px] max-w-full flex-col rounded-2xl bg-ink shadow-panel"
        >
          <div role="tablist" className="flex shrink-0 gap-1 p-2">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition-colors ${
                  tab === id ? 'bg-accent text-white' : 'text-fg-soft hover:bg-raised'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          {(tab === 'emoji' || tab === 'gif') && (
            <label className="mx-3 mb-2 flex h-9 shrink-0 items-center gap-2 rounded-xl bg-panel px-3">
              <Search className="h-4 w-4 shrink-0 text-fg-mute" />
              <input
                autoFocus
                value={query}
                aria-label="Emoji veya GIF ara"
                placeholder={tab === 'gif' ? 'GIF ara' : 'Emoji ara, örneğin kahkaha'}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // It stands inside the form of the message.
                  if (e.key === 'Enter') e.preventDefault();
                }}
                className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-fg-mute focus:outline-none"
              />
            </label>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto rounded-b-2xl bg-ink px-3 pb-3">
            {tab === 'emoji' && (
              <EmojiList recent={recent} query={query} inputRef={inputRef} onChange={onChange} />
            )}
            {tab === 'gif' && onGif && (
              <GifList
                query={query}
                onSelect={(gif) => {
                  onGif(gif);
                  setOpen(false);
                }}
              />
            )}
            {tab === 'format' && (
              <FormatList
                inputRef={inputRef}
                onChange={(text) => {
                  onChange(text);
                  setOpen(false);
                }}
              />
            )}
            {tab === 'poll' && pollChannelId && (
              <PollForm channelId={pollChannelId} onDone={() => setOpen(false)} />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
