import { z } from 'zod';
import type { ThemeColors } from './themes';

const HexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

/** The colors a person picks; every other tone is derived from them. */
export const CustomThemeSchema = z.object({
  background: HexColorSchema,
  panel: HexColorSchema,
  accent: HexColorSchema,
});
export type CustomTheme = z.infer<typeof CustomThemeSchema>;

export const CUSTOM_THEME_ID = 'ozel';
export const DEFAULT_CUSTOM_THEME: CustomTheme = {
  background: '#1f2024',
  panel: '#2e2f35',
  accent: '#586bc4',
};

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** The dimmest text of the interface. */
const MUTED_TEXT: Rgb = [177, 179, 188];
const MIN_CONTRAST = 4.5;
const STEP = 0.02;

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const format = (color: Rgb): string =>
  `#${color.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
const mix = (from: Rgb, to: Rgb, share: number): Rgb =>
  from.map((c, i) => Math.round(c + (to[i]! - c) * share)) as Rgb;

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Moves a color step by step towards another one until the text on it can be read. */
function moveUntil(color: Rgb, target: Rgb, isReadable: (candidate: Rgb) => boolean): Rgb {
  for (let share = 0; share < 1; share += STEP) {
    const candidate = mix(color, target, share);
    if (isReadable(candidate)) return candidate;
  }
  return target;
}

/** Text is light in every theme, so colors that are too bright become darker. */
export function deriveThemeColors(theme: CustomTheme): ThemeColors {
  const carriesText = (color: Rgb): boolean => contrast(MUTED_TEXT, color) >= MIN_CONTRAST;
  const cardOf = (panel: Rgb): Rgb => mix(panel, WHITE, 0.05);

  const ink = moveUntil(parse(theme.background), BLACK, carriesText);
  const panel = moveUntil(parse(theme.panel), BLACK, (c) => carriesText(cardOf(c)));
  const card = cardOf(panel);
  const accent = moveUntil(parse(theme.accent), BLACK, (c) => contrast(WHITE, c) >= MIN_CONTRAST);
  const accentSoft = moveUntil(
    mix(accent, WHITE, 0.5),
    WHITE,
    (c) => contrast(c, card) >= MIN_CONTRAST,
  );
  return {
    ink: format(ink),
    panel: format(panel),
    card: format(card),
    raised: format(mix(panel, WHITE, 0.11)),
    raisedHi: format(mix(panel, WHITE, 0.18)),
    accent: format(accent),
    accentHi: format(mix(accent, WHITE, 0.1)),
    accentSoft: format(accentSoft),
  };
}

export function themeContrast(a: string, b: string): number {
  return contrast(parse(a), parse(b));
}
