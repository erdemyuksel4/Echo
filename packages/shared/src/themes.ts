/** Colors that change with the theme. Text and status colors are the same in every theme. */
export interface ThemeColors {
  ink: string;
  panel: string;
  card: string;
  raised: string;
  raisedHi: string;
  accent: string;
  accentHi: string;
  accentSoft: string;
}

export const THEMES = [
  {
    id: 'gece',
    label: 'Gece',
    colors: {
      ink: '#1f2024',
      panel: '#2e2f35',
      card: '#383a40',
      raised: '#44464e',
      raisedHi: '#53565f',
      accent: '#586bc4',
      accentHi: '#6679d2',
      accentSoft: '#b3c0f5',
    },
  },
  {
    id: 'buz',
    label: 'Buz mavisi',
    colors: {
      ink: '#15202e',
      panel: '#1f2e40',
      card: '#293b50',
      raised: '#354961',
      raisedHi: '#445a75',
      accent: '#2a6bcb',
      accentHi: '#3b7bdc',
      accentSoft: '#acd3ff',
    },
  },
  {
    id: 'orman',
    label: 'Orman',
    colors: {
      ink: '#17221c',
      panel: '#223129',
      card: '#2c3e34',
      raised: '#384c41',
      raisedHi: '#475e51',
      accent: '#26784f',
      accentHi: '#2f8a5d',
      accentSoft: '#a3e6c3',
    },
  },
  {
    id: 'mor',
    label: 'Mor',
    colors: {
      ink: '#201a2c',
      panel: '#2e263e',
      card: '#3a314d',
      raised: '#483d5e',
      raisedHi: '#594c72',
      accent: '#7c52c4',
      accentHi: '#8d64d4',
      accentSoft: '#d3bcfa',
    },
  },
  {
    id: 'gul',
    label: 'Gül',
    colors: {
      ink: '#291a20',
      panel: '#3a262e',
      card: '#48313a',
      raised: '#573d48',
      raisedHi: '#694c58',
      accent: '#b54468',
      accentHi: '#c4577a',
      accentSoft: '#fabdd0',
    },
  },
  {
    id: 'siyah',
    label: 'Siyah',
    colors: {
      ink: '#050506',
      panel: '#101113',
      card: '#1b1c1f',
      raised: '#28292d',
      raisedHi: '#3a3b41',
      accent: '#586bc4',
      accentHi: '#6679d2',
      accentSoft: '#b3c0f5',
    },
  },
] as const satisfies readonly { id: string; label: string; colors: ThemeColors }[];

export type Theme = (typeof THEMES)[number];
export type ThemeId = Theme['id'];
export const DEFAULT_THEME_ID: ThemeId = 'gece';

/** An unknown id, such as one from a newer version, falls back to the default theme. */
export function themeById(id: string | null): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}
