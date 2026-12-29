import React from 'react';
import { countOnlyEmojis } from '../services/emojis';
import { RichText } from './RichText';

const bigSize = (count: number): string => {
  if (count === 1) return 'text-[96px]';
  return count <= 3 ? 'text-[64px]' : 'text-[40px]';
};

/** The text of a message. Emojis without any words are shown as large as a picture. */
export const MessageText = React.memo<{ text: string }>(function MessageText({ text }) {
  const count = countOnlyEmojis(text);
  if (count === 0) return <RichText text={text} />;
  return (
    <div data-big-emojis className={`leading-tight ${bigSize(count)}`}>
      {text.trim()}
    </div>
  );
});
