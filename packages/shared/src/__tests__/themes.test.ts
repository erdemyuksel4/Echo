import { describe, it, expect } from 'vitest';
import { DEFAULT_THEME_ID, THEMES, themeById } from '../themes';

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const WHITE = '#ffffff';
const MUTED_TEXT = '#b1b3bc';

describe('themes', () => {
  it.each(THEMES.map((t) => [t.label, t.colors] as const))('%s is readable', (_label, colors) => {
    expect(contrast(WHITE, colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(MUTED_TEXT, colors.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.accentSoft, colors.card)).toBeGreaterThanOrEqual(4.5);
  });

  it('falls back to the default theme', () => {
    expect(themeById('no-such-theme').id).toBe(DEFAULT_THEME_ID);
    expect(themeById(null).id).toBe(DEFAULT_THEME_ID);
    expect(themeById('orman').id).toBe('orman');
  });
});
