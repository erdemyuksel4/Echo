/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Surfaces and accent come from the chosen theme (packages/shared/src/themes.ts).
        // Surfaces, darkest to lightest. Depth comes from tone, not from borders.
        ink: 'rgb(var(--ink) / <alpha-value>)',
        panel: 'rgb(var(--panel) / <alpha-value>)',
        card: 'rgb(var(--card) / <alpha-value>)',
        raised: {
          DEFAULT: 'rgb(var(--raised) / <alpha-value>)',
          hi: 'rgb(var(--raised-hi) / <alpha-value>)',
        },
        line: 'rgb(255 255 255 / 0.05)',
        fg: { DEFAULT: '#eceef2', soft: '#d0d2d9', mute: '#b1b3bc', faint: '#a0a2ac' },
        // White text on `accent` keeps a 4.5:1 contrast.
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          hi: 'rgb(var(--accent-hi) / <alpha-value>)',
          soft: 'rgb(var(--accent-soft) / <alpha-value>)',
        },
        // Status colors, in the playful tones of the new look.
        emerald: { 300: '#7be5b4', 400: '#3ad38b', 500: '#2fbf7b', 600: '#1c7d4f' },
        rose: { 300: '#f9b0b1', 400: '#f58a8c', 500: '#ee6366', 600: '#c23b41' },
        amber: { 300: '#fbe08c', 400: '#f9ce4b', 500: '#f2bd2c' },
        purple: { 400: '#b99bf8', 500: '#a882f7' },
      },
      borderRadius: {
        DEFAULT: '8px',
        md: '10px',
        lg: '12px',
        xl: '16px',
        '2xl': '20px',
        '3xl': '24px',
      },
      boxShadow: { panel: '0 12px 32px rgb(0 0 0 / 0.35)' },
      fontSize: { xs: ['13px', '19px'], sm: ['15px', '22px'] },
      keyframes: {
        indeterminate: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(250%)' },
        },
      },
      animation: {
        indeterminate: 'indeterminate 1.5s cubic-bezier(0.4, 0, 0.2, 1) infinite',
      },
    },
  },
  plugins: [],
};
