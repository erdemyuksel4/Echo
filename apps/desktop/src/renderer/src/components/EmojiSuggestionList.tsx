import React from 'react';
import type { EmojiSuggestions } from '../hooks/useEmojiSuggestions';

/** Over the message field; the field keeps the focus. */
export const EmojiSuggestionList: React.FC<{ suggestions: EmojiSuggestions }> = ({
  suggestions: { matches, index, setIndex, choose },
}) => {
  if (matches.length === 0) return null;
  return (
    <div
      role="listbox"
      aria-label="Emoji önerileri"
      className="absolute bottom-full left-4 right-4 z-50 mb-2 max-h-56 overflow-y-auto rounded-2xl bg-ink p-2 shadow-panel"
    >
      {matches.map((match, i) => (
        <button
          key={match.emoji}
          type="button"
          role="option"
          aria-selected={i === index}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setIndex(i)}
          onClick={() => choose(match)}
          className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs ${
            i === index ? 'bg-accent/30 text-white' : 'text-fg-soft'
          }`}
        >
          <span className="text-xl leading-none">{match.emoji}</span>
          <span className="shrink-0 font-semibold">:{match.code}:</span>
          <span className="min-w-0 truncate text-fg-mute">{match.name}</span>
        </button>
      ))}
    </div>
  );
};
