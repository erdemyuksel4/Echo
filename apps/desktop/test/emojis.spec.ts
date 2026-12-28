import { expect, it } from 'vitest';
import { countOnlyEmojis, EMOJI_GROUPS, insertAt } from '../src/renderer/src/services/emojis';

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

it('counts emojis only when there is nothing else', () => {
  expect(countOnlyEmojis('😂')).toBe(1);
  expect(countOnlyEmojis(' 👨‍👩‍👧 ❤️ 👍🏽 ')).toBe(3);
  for (const text of ['', 'selam 😂', '1', '#', '😂'.repeat(40)]) {
    expect(countOnlyEmojis(text)).toBe(0);
  }
});
