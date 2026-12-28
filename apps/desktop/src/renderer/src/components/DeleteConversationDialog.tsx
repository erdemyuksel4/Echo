import React, { useState } from 'react';
import { dmWebSocketService } from '../services/dmWebsocket';
import { sharesGroupWith } from '../services/groupMembers';
import { DialogFrame } from './ChannelDialogs';

interface Props {
  peerId: string;
  peerName: string;
  onClose: () => void;
}

export const DeleteConversationDialog: React.FC<Props> = ({ peerId, peerName, onClose }) => {
  const [error, setError] = useState('');
  return (
    <DialogFrame title={`${peerName} ile sohbet silinsin mi?`} onClose={onClose}>
      <p className="text-xs text-fg-soft">
        Bütün mesajlar senin tarafından silinir. {peerName} kendi kopyasını görmeye devam eder. Bu
        geri alınamaz.
      </p>
      <p className="mt-2 text-xs text-fg-soft">
        {sharesGroupWith(peerId)
          ? 'Ortak bir grubunuz olduğu için profili durur.'
          : 'Cihazında kayıtlı profili de silinir.'}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-400">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" autoFocus className="pill-quiet" onClick={onClose}>
          Vazgeç
        </button>
        <button
          type="button"
          className="pill bg-rose-600 text-white hover:bg-rose-500"
          onClick={() => {
            if (dmWebSocketService.deleteThread(peerId)) onClose();
            else setError('Sunucuya bağlı değilsin. Bağlanınca tekrar dene.');
          }}
        >
          Sohbeti sil
        </button>
      </div>
    </DialogFrame>
  );
};
