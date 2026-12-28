import React, { useState } from 'react';
import { Smile } from 'lucide-react';
import { EMOJI_GROUPS, insertAt, readRecentEmojis, rememberEmoji } from '../services/emojis';

interface Props {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (text: string) => void;
  onToggle?: (isOpen: boolean) => void;
}

/** The emoji button of a message field; the list opens above the nearest positioned parent. It stays open, so that several can be chosen. */
export const EmojiPicker: React.FC<Props> = ({ inputRef, onChange, onToggle }) => {
  const [recent, setRecent] = useState<string[] | null>(null);
  const isOpen = recent !== null;
  const setOpen = (open: boolean): void => {
    setRecent(open ? readRecentEmojis() : null);
    onToggle?.(open);
  };

  const choose = (emoji: string): void => {
    const input = inputRef.current;
    if (!input) return;
    const end = input.selectionEnd ?? input.value.length;
    const next = insertAt(input.value, input.selectionStart ?? end, end, emoji);
    onChange(next.text);
    rememberEmoji(emoji);
    // The field keeps its cursor without the focus, which stays here for the next one.
    setTimeout(() => input.setSelectionRange(next.cursor, next.cursor), 0);
  };

  const groups = recent?.length
    ? [{ label: 'Son kullanılanlar', emojis: recent }, ...EMOJI_GROUPS]
    : EMOJI_GROUPS;

  return (
    <div
      className="shrink-0"
      onBlur={(e) => {
        if (isOpen && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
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
        title="Emoji Ekle"
        aria-label="Emoji Ekle"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className={`icon-button ${isOpen ? '!bg-accent text-white' : '!bg-transparent hover:!bg-raised'}`}
      >
        <Smile className="h-4 w-4" />
      </button>
      {isOpen && (
        <div
          role="dialog"
          aria-label="Emojiler"
          tabIndex={-1}
          className="absolute bottom-full right-0 z-30 mb-3 h-[300px] w-[328px] max-w-full overflow-y-auto rounded-2xl bg-ink p-3 shadow-panel"
        >
          {groups.map((group) => (
            <section key={group.label} className="mb-3 last:mb-0">
              <h3 className="mb-1 select-none text-xs font-semibold text-fg-mute">{group.label}</h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))]">
                {group.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={emoji}
                    onClick={() => choose(emoji)}
                    className="flex h-9 items-center justify-center rounded-lg text-xl hover:bg-raised"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
