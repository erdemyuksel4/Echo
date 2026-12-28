import { themeById, type ThemeColors, type ThemeId } from '@echo/shared';
import { usePanelWindowStore } from '../stores/usePanelWindowStore';

const STORAGE_KEY = 'echo_theme';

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

export function getThemeId(): ThemeId {
  try {
    return themeById(localStorage.getItem(STORAGE_KEY)).id;
  } catch {
    return themeById(null).id;
  }
}

/** Colors one window's document; every detached panel has a document of its own. */
export function applyTheme(target: Document, id: ThemeId = getThemeId()): void {
  const { colors } = themeById(id);
  for (const key of Object.keys(VARIABLES) as (keyof ThemeColors)[]) {
    target.documentElement.style.setProperty(VARIABLES[key], channels(colors[key]));
  }
}

export function setTheme(id: ThemeId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // The theme then lasts until the app closes
  }
  applyTheme(document, id);
  for (const host of Object.values(usePanelWindowStore.getState().hosts)) {
    if (!host.closed) applyTheme(host.document, id);
  }
}
