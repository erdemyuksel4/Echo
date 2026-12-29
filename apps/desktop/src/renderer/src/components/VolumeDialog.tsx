import React from 'react';
import { SoundMixer } from './SoundMixer';
import { Backdrop } from './ui/Backdrop';

export const VolumeDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <Backdrop onClose={onClose}>
      <div
        role="dialog"
        aria-label="Ses yöneticisi"
        className="flex max-h-[80vh] w-full max-w-xl flex-col rounded-2xl bg-panel p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="panel-title">Ses yöneticisi</h2>
        </div>
        <div className="min-h-0 overflow-y-auto">
          <SoundMixer />
        </div>
      </div>
    </Backdrop>
  );
};
