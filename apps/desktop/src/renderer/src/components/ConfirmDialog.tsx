import React, { useState } from 'react';
import type { Confirmation } from '../stores/useDialogStore';
import { DialogFrame } from './ChannelDialogs';

/** Asks before something that cannot be undone. Stays open and says so when it did not work. */
export const ConfirmDialog: React.FC<Confirmation & { onClose: () => void }> = ({
  title,
  text,
  action,
  onConfirm,
  onClose,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const confirm = async (): Promise<void> => {
    setIsRunning(true);
    setHasFailed(false);
    if (await onConfirm()) onClose();
    else setHasFailed(true);
    setIsRunning(false);
  };

  return (
    <DialogFrame title={title} onClose={onClose}>
      <p className="text-xs leading-relaxed text-fg-soft">{text}</p>
      {hasFailed && (
        <p role="alert" className="mt-3 text-xs text-rose-400">
          Olmadı. Bağlantını kontrol edip tekrar dene.
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" autoFocus className="pill-quiet" onClick={onClose}>
          Vazgeç
        </button>
        <button
          type="button"
          disabled={isRunning}
          className="pill bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50"
          onClick={() => void confirm()}
        >
          {action}
        </button>
      </div>
    </DialogFrame>
  );
};
