import { z } from 'zod';

/** Light enough to be read on every theme. */
export const NAME_COLORS = {
  coral: { label: 'Mercan', hex: '#ffa091' },
  red: { label: 'Kırmızı', hex: '#ff6b6b' },
  orange: { label: 'Turuncu', hex: '#ff9a62' },
  amber: { label: 'Amber', hex: '#ffb84d' },
  yellow: { label: 'Sarı', hex: '#f9ce4b' },
  lime: { label: 'Limon', hex: '#b9e05c' },
  green: { label: 'Yeşil', hex: '#3ad38b' },
  mint: { label: 'Nane', hex: '#8af0c0' },
  teal: { label: 'Turkuaz', hex: '#5fd6cf' },
  sky: { label: 'Gök mavisi', hex: '#58b9ff' },
  blue: { label: 'Mavi', hex: '#8fb0ff' },
  violet: { label: 'Menekşe', hex: '#b195ff' },
  purple: { label: 'Mor', hex: '#d08cff' },
  pink: { label: 'Pembe', hex: '#f58ac1' },
  rose: { label: 'Gül', hex: '#ffb3c7' },
  white: { label: 'Beyaz', hex: '#ffffff' },
} as const;
export type NameColor = keyof typeof NAME_COLORS;

/** Fonts that come with Windows, with a similar one for other systems. Nothing is downloaded. */
export const NAME_FONTS = {
  comic: { label: 'Komik', family: '"Comic Sans MS", "Comic Neue", cursive' },
  hand: { label: 'El yazısı', family: '"Segoe Print", "Comic Neue", cursive' },
  script: { label: 'İmza', family: '"Segoe Script", "Brush Script MT", cursive' },
  serif: { label: 'Kitap', family: 'Georgia, "DejaVu Serif", serif' },
  mono: { label: 'Kod', family: 'Consolas, "DejaVu Sans Mono", monospace' },
  poster: { label: 'Afiş', family: 'Impact, "Arial Narrow", sans-serif' },
  type: { label: 'Daktilo', family: '"Courier New", "Liberation Mono", monospace' },
  round: { label: 'Geniş', family: 'Verdana, "DejaVu Sans", sans-serif' },
} as const;
export type NameFont = keyof typeof NAME_FONTS;

const keysOf = <Key extends string>(values: Record<Key, unknown>): [Key, ...Key[]] =>
  Object.keys(values) as [Key, ...Key[]];

/** How somebody's name looks to everybody. A newer app may know choices that this one does not. */
export const NameStyleSchema = z.object({
  /** Null for the color that the person's id stands for. */
  color: z.enum(keysOf(NAME_COLORS)).nullable().catch(null),
  font: z.enum(keysOf(NAME_FONTS)).nullable().catch(null),
  /** The newest choice counts when somebody uses two devices. */
  updatedAt: z.number().int().nonnegative(),
});
export type NameStyle = z.infer<typeof NameStyleSchema>;

const RANDOM_COLORS = keysOf(NAME_COLORS).filter((color) => color !== 'white');

/** Ids are random, so this gives everybody a random color that looks the same everywhere. */
export function randomNameColor(userId: string): NameColor {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return RANDOM_COLORS[Math.abs(hash) % RANDOM_COLORS.length]!;
}
