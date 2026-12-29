import React, { useState } from 'react';
import { insertAt, rememberEmoji } from '../services/emojis';
import { emojiQueryAt, searchEmojis, type EmojiMatch } from '../services/emojiSearch';

const MAX_SHOWN = 8;

export interface EmojiSuggestions {
  matches: EmojiMatch[];
  index: number;
  setIndex: (index: number) => void;
  choose: (match: EmojiMatch) => void;
  /** Call after every change of the text. */
  update: (input: HTMLInputElement) => void;
  /** Returns whether the key was meant for the list. */
  handleKey: (event: React.KeyboardEvent<HTMLInputElement>) => boolean;
  close: () => void;
}

/** Offers emojis while somebody writes `:lau` in a message field. */
export function useEmojiSuggestions(
  inputRef: React.RefObject<HTMLInputElement | null>,
  onChange: (text: string) => void,
): EmojiSuggestions {
  const [matches, setMatches] = useState<EmojiMatch[]>([]);
  const [index, setIndex] = useState(0);
  const close = (): void => setMatches([]);

  const choose = ({ emoji }: EmojiMatch): void => {
    const input = inputRef.current;
    if (!input) return;
    const cursor = input.selectionStart ?? input.value.length;
    const found = emojiQueryAt(input.value, cursor);
    close();
    if (!found) return;
    const next = insertAt(input.value, found.start, cursor, `${emoji} `);
    onChange(next.text);
    rememberEmoji(emoji);
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(next.cursor, next.cursor);
    }, 0);
  };

  return {
    matches,
    index,
    setIndex,
    choose,
    close,
    update: (input) => {
      const found = emojiQueryAt(input.value, input.selectionStart ?? input.value.length);
      setMatches(found ? searchEmojis(found.query, MAX_SHOWN) : []);
      setIndex(0);
    },
    handleKey: (event) => {
      const selected = matches[index];
      if (!selected) return false;
      if (event.key === 'ArrowDown') setIndex((index + 1) % matches.length);
      else if (event.key === 'ArrowUp') setIndex((index - 1 + matches.length) % matches.length);
      else if (event.key === 'Enter' || event.key === 'Tab') choose(selected);
      else if (event.key === 'Escape') close();
      else return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
  };
}
