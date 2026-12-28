import React, { useState } from 'react';
import type { Channel } from '@echo/shared';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { wsService } from '../services/websocket';

export const DialogFrame: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => {
  useEscapeClose(true, onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-label={title} className="w-full max-w-sm rounded-2xl bg-panel p-6">
        <h2 className="mb-4 text-base font-semibold text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
};

interface Props {
  channel: Channel;
  onClose: () => void;
}

export const RenameChannelDialog: React.FC<Props> = ({ channel, onClose }) => {
  const [name, setName] = useState(channel.name);
  return (
    <DialogFrame title="Kanalı yeniden adlandır" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && name.trim() !== channel.name)
            wsService.renameChannel(channel.id, name);
          onClose();
        }}
      >
        <input
          autoFocus
          value={name}
          maxLength={50}
          aria-label="Kanal adı"
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
          className="h-11 w-full rounded-xl bg-ink px-4 text-sm text-white"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="pill-quiet" onClick={onClose}>
            Vazgeç
          </button>
          <button type="submit" className="pill-primary" disabled={!name.trim()}>
            Kaydet
          </button>
        </div>
      </form>
    </DialogFrame>
  );
};

export const DeleteChannelDialog: React.FC<Props> = ({ channel, onClose }) => (
  <DialogFrame title={`${channel.name} silinsin mi?`} onClose={onClose}>
    <p className="text-xs text-fg-soft">
      {channel.type === 'text'
        ? 'Kanal ve içindeki bütün mesajlar herkes için silinir. Bu geri alınamaz.'
        : 'Ses kanalı herkes için silinir. Bu geri alınamaz.'}
    </p>
    <div className="mt-5 flex justify-end gap-2">
      <button type="button" autoFocus className="pill-quiet" onClick={onClose}>
        Vazgeç
      </button>
      <button
        type="button"
        className="pill bg-rose-600 text-white hover:bg-rose-500"
        onClick={() => {
          wsService.deleteChannel(channel.id);
          onClose();
        }}
      >
        Kanalı sil
      </button>
    </div>
  </DialogFrame>
);
