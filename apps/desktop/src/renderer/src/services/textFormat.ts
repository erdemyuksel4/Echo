export const TEXT_FORMATS = {
  bold: { label: 'Kalın', before: '**', after: '**' },
  italic: { label: 'İtalik', before: '*', after: '*' },
  underline: { label: 'Altı çizili', before: '__', after: '__' },
  strike: { label: 'Üstü çizili', before: '~~', after: '~~' },
  spoiler: { label: 'Spoiler', before: '||', after: '||' },
  code: { label: 'Kod', before: '`', after: '`' },
  heading: { label: 'Başlık', before: '# ', after: '' },
  small: { label: 'Küçük yazı', before: '-# ', after: '' },
  quote: { label: 'Alıntı', before: '> ', after: '' },
} as const;
export type TextFormat = keyof typeof TEXT_FORMATS;

interface Formatted {
  text: string;
  /** What is selected afterwards, so that typing goes on in the right place. */
  start: number;
  end: number;
}

/** Puts the marks of a format around the selection; those of a line go away the second time. */
export function applyFormat(
  text: string,
  start: number,
  end: number,
  format: TextFormat,
): Formatted {
  const { before, after } = TEXT_FORMATS[format];
  if (!after) {
    // Formats of a whole line go to its beginning.
    const line = text.lastIndexOf('\n', start - 1) + 1;
    const shift = before.length;
    if (text.startsWith(before, line)) {
      return {
        text: text.slice(0, line) + text.slice(line + shift),
        start: Math.max(line, start - shift),
        end: Math.max(line, end - shift),
      };
    }
    return {
      text: text.slice(0, line) + before + text.slice(line),
      start: start + shift,
      end: end + shift,
    };
  }
  const selected = text.slice(start, end);
  return {
    text: text.slice(0, start) + before + selected + after + text.slice(end),
    start: start + before.length,
    end: end + before.length,
  };
}

const KEYS: Record<string, TextFormat> = { b: 'bold', i: 'italic', u: 'underline' };

export function formatOfKey(event: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): TextFormat | null {
  // AltGr arrives as Ctrl+Alt and types a character on Turkish keyboards.
  if (!event.ctrlKey || event.altKey || event.shiftKey) return null;
  // Turkish keyboards have both ı and i.
  return KEYS[event.key.toLowerCase().replace('ı', 'i').replace('i̇', 'i')] ?? null;
}
