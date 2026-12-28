import React from 'react';
import {
  ALERT_SOUNDS,
  chooseAlertSound,
  findAlertSound,
  useAlertSoundStore,
} from '../services/alertSounds';
import { soundService } from '../services/sound';
import { useSoundLevelStore } from '../stores/useSoundLevelStore';

/** Choosing a notification sound also plays it. */
export const AlertSoundPicker: React.FC = () => {
  const chosen = findAlertSound(useAlertSoundStore((s) => s.id)).id;
  const isSilent = useSoundLevelStore((s) => s.alerts === 0);

  return (
    <section>
      <h3 className="section-label mb-2 px-2">Mesaj bildirimi sesi</h3>
      <div
        role="radiogroup"
        aria-label="Mesaj bildirimi sesi"
        className="flex flex-wrap gap-2 px-2"
      >
        {ALERT_SOUNDS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === chosen}
            className={id === chosen ? 'pill-primary' : 'pill-quiet'}
            onClick={() => {
              chooseAlertSound(id);
              soundService.previewAlert();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {isSilent && (
        <p className="mt-2 px-2 text-xs text-fg-mute">
          Duymak için “Mesaj bildirimi” düzeyini yükselt.
        </p>
      )}
    </section>
  );
};
