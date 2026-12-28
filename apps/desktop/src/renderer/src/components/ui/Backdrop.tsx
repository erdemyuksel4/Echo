import React from 'react';
import { useOverlayStore } from '../../stores/useOverlayStore';

interface Props {
  /** Called by a click beside the dialog. */
  onClose?: () => void;
  /** Keeps the panels out of reach in any case. */
  isBlocking?: boolean;
  children: React.ReactNode;
}

/**
 * What lies between a dialog and the panels. While clicks go to the app behind Echo it covers
 * nothing, so everything beside the dialog keeps working.
 */
export const Backdrop: React.FC<Props> = ({ onClose, isBlocking, children }) => {
  const clickThrough = useOverlayStore((s) => s.clickThrough);
  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 [&>*]:shadow-panel ${
        clickThrough && !isBlocking
          ? 'pointer-events-none [&>*]:pointer-events-auto'
          : 'bg-black/60'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      {children}
    </div>
  );
};
