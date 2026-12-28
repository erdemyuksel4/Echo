import { describe, expect, it } from 'vitest';
import {
  CustomThemeSchema,
  DEFAULT_CUSTOM_THEME,
  deriveThemeColors,
  themeContrast,
} from '../customTheme';

const LEVELS = ['00', '55', 'aa', 'ff'];
const COLORS = LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.map((b) => `#${r}${g}${b}`)));

describe('custom theme', () => {
  it.each(COLORS)('stays readable with %s everywhere', (color) => {
    const c = deriveThemeColors({ background: color, panel: color, accent: color });
    expect(themeContrast('#b1b3bc', c.ink)).toBeGreaterThanOrEqual(4.5);
    expect(themeContrast('#b1b3bc', c.panel)).toBeGreaterThanOrEqual(4.5);
    expect(themeContrast('#b1b3bc', c.card)).toBeGreaterThanOrEqual(4.5);
    expect(themeContrast('#ffffff', c.accent)).toBeGreaterThanOrEqual(4.5);
    expect(themeContrast(c.accentSoft, c.card)).toBeGreaterThanOrEqual(4.5);
    for (const hex of Object.values(c)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keeps readable colors as they were chosen', () => {
    const colors = deriveThemeColors(DEFAULT_CUSTOM_THEME);
    expect(colors.ink).toBe(DEFAULT_CUSTOM_THEME.background);
    expect(colors.panel).toBe(DEFAULT_CUSTOM_THEME.panel);
    expect(colors.accent).toBe(DEFAULT_CUSTOM_THEME.accent);
  });

  it('accepts only hex colors', () => {
    const bad = { ...DEFAULT_CUSTOM_THEME, accent: 'red;}' };
    expect(CustomThemeSchema.safeParse(bad).success).toBe(false);
  });
});
