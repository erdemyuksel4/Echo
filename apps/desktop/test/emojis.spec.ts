import { expect, it } from 'vitest';
import { EMOJI_GROUPS, insertAt } from '../src/renderer/src/services/emojis';

it('puts an emoji where the cursor is', () => {
  expect(insertAt('selam dünya', 5, 5, '😂')).toEqual({ text: 'selam😂 dünya', cursor: 7 });
  expect(insertAt('selam', 0, 5, '👍')).toEqual({ text: '👍', cursor: 2 });
});

it('lists every emoji once in its group, and only emojis', () => {
  for (const { emojis } of EMOJI_GROUPS) {
    expect(new Set(emojis).size).toBe(emojis.length);
    for (const emoji of emojis) expect(emoji).toMatch(/^\p{Extended_Pictographic}\uFE0F?$/u);
  }
});
