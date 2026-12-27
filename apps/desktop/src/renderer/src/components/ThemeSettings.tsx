import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { THEMES } from '@echo/shared';
import { getThemeId, setTheme } from '../services/theme';

export const ThemeSettings: React.FC = () => {
  const [selected, setSelected] = useState(getThemeId);
  return (
    <div role="radiogroup" aria-label="Tema" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {THEMES.map(({ id, label, colors }) => {
        const isSelected = id === selected;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => {
              setTheme(id);
              setSelected(id);
            }}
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
                <span
                  className="h-3 flex-1 rounded-full"
                  style={{ backgroundColor: colors.raised }}
                />
                <span className="h-5 w-9 rounded-full" style={{ backgroundColor: colors.accent }} />
              </span>
            </span>
            <span className="flex items-center justify-between px-1 pt-2 text-xs font-semibold text-white">
              {label}
              {isSelected && <Check className="h-4 w-4 text-accent-soft" />}
            </span>
          </button>
        );
      })}
    </div>
  );
};
