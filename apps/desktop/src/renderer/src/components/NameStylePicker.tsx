import React from 'react';
import {
  NAME_COLORS,
  NAME_FONTS,
  type NameColor,
  type NameFont,
  type NameStyle,
} from '@echo/shared';
import { lookOf, saveOwnNameStyle } from '../services/nameStyles';
import { useNameStyleStore } from '../stores/useNameStyleStore';

const COLORS = Object.keys(NAME_COLORS) as NameColor[];
const FONTS = [null, ...(Object.keys(NAME_FONTS) as NameFont[])];
const NOTHING: Pick<NameStyle, 'color' | 'font'> = { color: null, font: null };

/** Chooses the color and font of our own name; everybody sees it at once. */
export const NameStylePicker: React.FC<{ userId: string; name: string }> = ({ userId, name }) => {
  const { color, font } = useNameStyleStore((s) => s.styles[userId]) ?? NOTHING;
  const currentHex = lookOf(userId, { color, font }).color;
  return (
    <div className="w-full space-y-3 border-t border-line pt-4">
      <div>
        <div className="mb-2 text-xs font-semibold text-fg-soft">İsim rengi</div>
        <div role="radiogroup" aria-label="İsim rengi" className="flex flex-wrap gap-2">
          {COLORS.map((id) => {
            const { label, hex } = NAME_COLORS[id];
            const isChosen = hex === currentHex;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={isChosen}
                aria-label={label}
                title={label}
                style={{ backgroundColor: hex }}
                className={`h-8 w-8 rounded-full transition-transform hover:scale-110 ${
                  isChosen ? 'ring-2 ring-white ring-offset-2 ring-offset-card' : ''
                }`}
                onClick={() => saveOwnNameStyle({ color: id, font })}
              />
            );
          })}
        </div>
      </div>
      <div>
        <div className="mb-2 text-xs font-semibold text-fg-soft">İsim yazı tipi</div>
        <div role="radiogroup" aria-label="İsim yazı tipi" className="flex flex-wrap gap-2">
          {FONTS.map((id) => (
            <button
              key={id ?? 'normal'}
              type="button"
              role="radio"
              aria-checked={font === id}
              title={id ? NAME_FONTS[id].label : 'Normal'}
              style={lookOf(userId, { color, font: id })}
              className={`max-w-[180px] truncate rounded-xl bg-ink px-3 py-2 text-sm font-semibold ${
                font === id ? 'ring-2 ring-inset ring-accent-hi' : 'hover:bg-raised'
              }`}
              onClick={() => saveOwnNameStyle({ color, font: id })}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-fg-mute">
        Hemen kaydedilir ve gruplarının sunucusunda saklanır. Gruplarındaki herkes adını böyle
        görür.
      </p>
    </div>
  );
};
