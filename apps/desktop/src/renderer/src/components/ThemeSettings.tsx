import React, { useState } from 'react';
import { Check } from 'lucide-react';
import {
  CUSTOM_THEME_ID,
  deriveThemeColors,
  THEMES,
  type CustomTheme,
  type ThemeColors,
} from '@echo/shared';
import {
  getCustomTheme,
  getThemeChoice,
  setCustomTheme,
  setTheme,
  type ThemeChoice,
} from '../services/theme';

const CUSTOM_COLORS: { key: keyof CustomTheme; label: string }[] = [
  { key: 'background', label: 'Arka plan' },
  { key: 'panel', label: 'Panel' },
  { key: 'accent', label: 'Vurgu' },
];

const ThemeOption: React.FC<{
  label: string;
  colors: ThemeColors;
  isSelected: boolean;
  onSelect: () => void;
}> = ({ label, colors, isSelected, onSelect }) => (
  <button
    type="button"
    role="radio"
    aria-checked={isSelected}
    onClick={onSelect}
    className={`rounded-xl p-2 text-left transition-colors ${
      isSelected ? 'bg-raised' : 'bg-card hover:bg-raised'
    }`}
  >
    <span
      aria-hidden="true"
      className="flex h-16 flex-col overflow-hidden rounded-lg"
      style={{ backgroundColor: colors.panel }}
    >
      <span className="h-4" style={{ backgroundColor: colors.ink }} />
      <span className="flex flex-1 items-center gap-2 px-2.5">
        <span className="h-3 flex-1 rounded-full" style={{ backgroundColor: colors.raised }} />
        <span className="h-5 w-9 rounded-full" style={{ backgroundColor: colors.accent }} />
      </span>
    </span>
    <span className="flex items-center justify-between px-1 pt-2 text-xs font-semibold text-white">
      {label}
      {isSelected && <Check className="h-4 w-4 text-accent-soft" />}
    </span>
  </button>
);

export const ThemeSettings: React.FC = () => {
  const [selected, setSelected] = useState<ThemeChoice>(getThemeChoice);
  const [custom, setCustom] = useState(getCustomTheme);

  const select = (choice: ThemeChoice): void => {
    setTheme(choice);
    setSelected(choice);
  };

  const changeColor = (key: keyof CustomTheme, color: string): void => {
    const next = { ...custom, [key]: color };
    setCustom(next);
    setCustomTheme(next);
    setSelected(CUSTOM_THEME_ID);
  };

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Tema" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {THEMES.map(({ id, label, colors }) => (
          <ThemeOption
            key={id}
            label={label}
            colors={colors}
            isSelected={id === selected}
            onSelect={() => select(id)}
          />
        ))}
        <ThemeOption
          label="Kendi temam"
          colors={deriveThemeColors(custom)}
          isSelected={selected === CUSTOM_THEME_ID}
          onSelect={() => select(CUSTOM_THEME_ID)}
        />
      </div>

      <div className="rounded-xl bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold text-white">Kendi renklerin</h3>
        <div className="grid grid-cols-3 gap-3">
          {CUSTOM_COLORS.map(({ key, label }) => (
            <label key={key} className="cursor-pointer text-xs text-fg-soft">
              <input
                type="color"
                value={custom[key]}
                onChange={(e) => changeColor(key, e.target.value)}
                className="mb-1.5 block h-10 w-full cursor-pointer rounded-lg border-0 bg-raised p-1"
              />
              {label}
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-fg-mute">
          Yazılar açık renk olduğu için çok parlak seçtiğin renkler biraz koyulaştırılır.
        </p>
      </div>
    </div>
  );
};
