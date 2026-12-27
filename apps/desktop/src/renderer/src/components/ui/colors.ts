const PALETTE = [
  '#f2777a',
  '#a882f7',
  '#3ad38b',
  '#f9ce4b',
  '#58b9ff',
  '#ff9a62',
  '#f58ac1',
  '#5fd6cf',
] as const;

const DARK_TEXT = '#1f2024';
const LIGHT_TEXT = '#ffffff';

/** The same id always gets the same color. */
export function colorFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length] ?? PALETTE[0];
}

/** Text color that stays readable on a user-chosen background. */
export function textColorOn(background: string): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(background);
  if (!match) return LIGHT_TEXT;
  const [r = 0, g = 0, b = 0] = match.slice(1).map((hex) => {
    const value = parseInt(hex, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? DARK_TEXT : LIGHT_TEXT;
}
