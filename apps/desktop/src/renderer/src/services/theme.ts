import {
  CUSTOM_THEME_ID,
  CustomThemeSchema,
  DEFAULT_CUSTOM_THEME,
  deriveThemeColors,
  themeById,
  type CustomTheme,
  type ThemeColors,
  type ThemeId,
} from '@echo/shared';
import { usePanelWindowStore } from '../stores/usePanelWindowStore';

const STORAGE_KEY = 'echo_theme';
const CUSTOM_STORAGE_KEY = 'echo_theme_custom';

export type ThemeChoice = ThemeId | typeof CUSTOM_THEME_ID;

const VARIABLES: Record<keyof ThemeColors, string> = {
  ink: '--ink',
  panel: '--panel',
  card: '--card',
  raised: '--raised',
  raisedHi: '--raised-hi',
  accent: '--accent',
  accentHi: '--accent-hi',
  accentSoft: '--accent-soft',
};

/** Tailwind adds the opacity itself, so it needs the plain channels. */
function channels(hex: string): string {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
}

export function getThemeChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === CUSTOM_THEME_ID ? stored : themeById(stored).id;
  } catch {
    return themeById(null).id;
  }
}

export function getCustomTheme(): CustomTheme {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CUSTOM_STORAGE_KEY) ?? 'null');
    const parsed = CustomThemeSchema.safeParse(stored);
    return parsed.success ? parsed.data : DEFAULT_CUSTOM_THEME;
  } catch {
    return DEFAULT_CUSTOM_THEME;
  }
}

/** Colors one window's document; every detached panel has a document of its own. */
export function applyTheme(target: Document): void {
  const choice = getThemeChoice();
  const colors =
    choice === CUSTOM_THEME_ID ? deriveThemeColors(getCustomTheme()) : themeById(choice).colors;
  for (const key of Object.keys(VARIABLES) as (keyof ThemeColors)[]) {
    target.documentElement.style.setProperty(VARIABLES[key], channels(colors[key]));
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.warn('Theme could not be saved:', err);
  }
}

export function setTheme(choice: ThemeChoice): void {
  save(STORAGE_KEY, choice);
  applyTheme(document);
  for (const host of Object.values(usePanelWindowStore.getState().hosts)) {
    if (!host.closed) applyTheme(host.document);
  }
}

export function setCustomTheme(theme: CustomTheme): void {
  save(CUSTOM_STORAGE_KEY, JSON.stringify(theme));
  setTheme(CUSTOM_THEME_ID);
}
