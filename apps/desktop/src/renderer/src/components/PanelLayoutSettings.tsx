import React from 'react';
import { PANEL_SIZE_MODES, SLOT_IDS, SLOTS } from '@echo/shared';
import { SIZE_MODE_LABELS } from '../services/panelLayout';
import { useLayoutStore } from '../stores/useLayoutStore';

export const PanelLayoutSettings: React.FC = () => {
  const { layout, resize, reset } = useLayoutStore();
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">Panel düzeni</h3>
        <button type="button" className="pill-quiet" onClick={reset}>
          Varsayılana dön
        </button>
      </div>
      <p className="mb-3 mt-1 text-xs text-fg-mute">
        Paneli üstündeki gri şeritten tutup başka bir panelin yanına, üstüne veya altına sürükle.
        Boyutunu sağ ve alt kenarından değiştir, kenara çift tıklarsan eski boyutuna döner. İyice
        sıkıştırırsan panel küçük haline geçer.
      </p>
      <div className="space-y-2 rounded-xl bg-card p-4">
        {SLOT_IDS.map((id) => (
          <div
            key={id}
            role="radiogroup"
            aria-label={`${SLOTS[id].title} boyutu`}
            className="flex items-center gap-2"
          >
            <span className="min-w-0 flex-1 truncate text-sm text-white">{SLOTS[id].title}</span>
            {PANEL_SIZE_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={layout.sizes[id].mode === mode}
                className={layout.sizes[id].mode === mode ? 'pill-primary' : 'pill-quiet'}
                onClick={() => resize(id, { mode })}
              >
                {SIZE_MODE_LABELS[mode]}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-fg-mute">
        Esnek: senin seçtiğin boyut. Kapla: kalan bütün alan. Minimal: yalnızca simgeler, tıklayınca
        panelin tamamı kısa süreliğine açılır. Sohbet minimalde yalnızca daralır.
      </p>
    </section>
  );
};
