import React from 'react';
import { X } from 'lucide-react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { SoundMixer } from './SoundMixer';
import { Backdrop } from './ui/Backdrop';

export const VolumeDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useEscapeClose(true, onClose);

  return (
    <Backdrop onClose={onClose}>
      <div
        role="dialog"
        aria-label="Ses yöneticisi"
        className="flex max-h-[80vh] w-full max-w-xl flex-col rounded-2xl bg-panel p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="panel-title">Ses yöneticisi</h2>
          <button type="button" autoFocus onClick={onClose} className="icon-button" title="Kapat">
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto">
          <SoundMixer />
        </div>
      </div>
    </Backdrop>
  );
};
