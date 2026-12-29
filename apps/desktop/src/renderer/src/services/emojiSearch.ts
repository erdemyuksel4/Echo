import names from './emojiNames.json';

/**
 * English short codes (emojibase, MIT) and Turkish names (Unicode CLDR, Unicode License) of the
 * emojis that Echo offers.
 */
const simplify = (text: string): string =>
  text.toLocaleLowerCase('tr').replaceAll('ı', 'i').normalize('NFD').replace(/\p{M}/gu, '');

export interface EmojiMatch {
  emoji: string;
  /** Short code without the colons. */
  code: string;
  name: string;
}

const ENTRIES = Object.entries(names).map(([emoji, [codes = '', turkish = '']]) => ({
  emoji,
  code: codes.split(' ')[0] ?? '',
  name: turkish.split(',')[0] ?? '',
  codes: codes.split(' '),
  names: turkish.split(',').map(simplify),
}));

/** Best ones first: what the code or the whole name begins with, then any word in it. */
export function searchEmojis(query: string, limit = Infinity): EmojiMatch[] {
  const wanted = simplify(query.trim()).replaceAll('_', ' ');
  if (!wanted) return [];
  const rank = (entry: (typeof ENTRIES)[number]): number => {
    const codes = entry.codes.map((c) => c.replaceAll('_', ' '));
    // Its own name counts more than a word that also fits, like "ateş" for the thermometer.
    if (codes.includes(wanted) || entry.names[0] === wanted) return 0;
    if (codes.some((c) => c.startsWith(wanted))) return 1;
    if (entry.names.some((n) => n.startsWith(wanted))) return 2;
    return [...codes, ...entry.names].some((n) => n.includes(` ${wanted}`)) ? 3 : -1;
  };
  return ENTRIES.map((entry) => ({ entry, rank: rank(entry) }))
    .filter((match) => match.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map(({ entry: { emoji, code, name } }) => ({ emoji, code, name }));
}

/** The `:lau` that is being written in front of the cursor. Two letters, so `:D` stays itself. */
export function emojiQueryAt(
  text: string,
  cursor: number,
): { start: number; query: string } | null {
  const match = /(?:^|\s):([\p{L}\p{N}_+-]{2,})$/u.exec(text.slice(0, cursor));
  if (!match?.[1]) return null;
  return { start: cursor - match[1].length - 1, query: match[1] };
}
