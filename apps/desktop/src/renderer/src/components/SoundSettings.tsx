import React, { useState } from 'react';
import { SOUND_CATEGORIES, soundService, type SoundCategory } from '../services/sound';

const PREVIEW = {
  messages: 'message',
  voice: 'join',
  streams: 'streamStart',
  music: 'botJoin',
  ownMic: 'unmute',
} as const satisfies Record<SoundCategory, string>;

/** One switch per kind of sound, shown while sounds are on. */
export const SoundSettings: React.FC = () => {
  const [, refresh] = useState(0);
  return (
    <div className="flex flex-wrap gap-1.5 px-1">
      {SOUND_CATEGORIES.map(({ id, label }) => {
        const isOn = soundService.isCategoryEnabled(id);
        return (
          <button
            key={id}
            type="button"
            role="switch"
            aria-checked={isOn}
            className={`${isOn ? 'pill-primary' : 'pill-quiet'} !px-3 !py-1.5 !text-xs`}
            onClick={() => {
              soundService.setCategoryEnabled(id, !isOn);
              soundService.play(PREVIEW[id]);
              refresh((n) => n + 1);
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
};
