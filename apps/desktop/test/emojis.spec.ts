import { expect, it } from 'vitest';
import names from '../src/renderer/src/services/emojiNames.json';
import { emojiQueryAt, searchEmojis } from '../src/renderer/src/services/emojiSearch';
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

it('finds emojis by English code and Turkish name', () => {
  expect(searchEmojis('lau', 3).map((m) => m.emoji)).toContain('😆');
  expect(searchEmojis('kahkaha').map((m) => m.emoji)).toContain('😂');
  // Also without Turkish letters
  expect(searchEmojis('ates')[0]?.emoji).toBe('🔥');
  expect(searchEmojis('ATEŞ')[0]?.emoji).toBe('🔥');
  expect(searchEmojis('red_heart')[0]?.emoji).toBe('❤️');
  expect(searchEmojis('  ')).toEqual([]);
  expect(searchEmojis('qqqq')).toEqual([]);
});

it('has a code and a name for every emoji', () => {
  for (const emoji of EMOJI_GROUPS.flatMap((g) => g.emojis)) {
    const [codes, turkish] = (names as Record<string, string[]>)[emoji] ?? [];
    expect(codes && turkish, emoji).toBeTruthy();
  }
});

it('sees a started emoji only after a space, and not in times, links or :D', () => {
  expect(emojiQueryAt('selam :lau', 10)).toEqual({ start: 6, query: 'lau' });
  expect(emojiQueryAt(':gül dünya', 4)).toEqual({ start: 0, query: 'gül' });
  for (const text of ['saat 12:30', 'https://a', ':D', ': la', 'a:lau']) {
    expect(emojiQueryAt(text, text.length)).toBeNull();
  }
});
