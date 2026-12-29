import React, { useEffect, useRef } from 'react';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useOutsideClose } from '../../hooks/useOutsideClose';
import { useOverlayStore } from '../../stores/useOverlayStore';

interface Props {
  /** Called by Esc and by a click anywhere beside the dialog. */
  onClose?: () => void;
  /** Keeps the panels out of reach in any case. */
  isBlocking?: boolean;
  children: React.ReactNode;
}

/**
 * What lies between a dialog and the panels, and what closes the dialog. While clicks go to the
 * app behind Echo it covers nothing.
 */
export const Backdrop: React.FC<Props> = ({ onClose, isBlocking, children }) => {
  const clickThrough = useOverlayStore((s) => s.clickThrough);
  const dialogRef = useRef<HTMLElement | null>(null);
  useEscapeClose(Boolean(onClose), () => onClose?.());
  useOutsideClose(dialogRef, Boolean(onClose), onClose);

  // Otherwise Enter would press the button behind it once more.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.contains(dialog.ownerDocument.activeElement)) return;
    dialog.tabIndex = -1;
    dialog.focus();
  }, []);

  return (
    <div
      data-backdrop
      ref={(backdrop) => {
        dialogRef.current = backdrop?.firstElementChild as HTMLElement | null;
      }}
      className={`fixed inset-x-0 bottom-0 top-[var(--title-bar,0px)] z-50 flex items-center justify-center p-4 [&>*]:shadow-panel [&>*]:!outline-none ${
        clickThrough && !isBlocking
          ? 'pointer-events-none [&>*]:pointer-events-auto'
          : 'bg-black/60'
      }`}
    >
      {children}
    </div>
  );
};
