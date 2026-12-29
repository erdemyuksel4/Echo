import React from 'react';
import { searchEmojis } from '../services/emojiSearch';
import { EMOJI_GROUPS, insertAt, rememberEmoji } from '../services/emojis';

interface Props {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (text: string) => void;
  /** The ones used last, as they were when the list was opened. */
  recent: string[];
  query: string;
}

/** All emojis; it stays open, so that several can be chosen. */
export const EmojiList: React.FC<Props> = ({ inputRef, onChange, recent, query }) => {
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

  const found = query.trim() ? searchEmojis(query).map((m) => m.emoji) : null;
  const groups = found
    ? [{ label: found.length > 0 ? 'Bulunanlar' : 'Bu adda bir emoji yok', emojis: found }]
    : [
        ...(recent.length > 0 ? [{ label: 'Son kullanılanlar', emojis: recent }] : []),
        ...EMOJI_GROUPS,
      ];

  return (
    <div aria-label="Emojiler">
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
  );
};
