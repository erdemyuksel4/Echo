import { useEffect, useRef } from 'react';

const openLayers: Array<() => void> = [];

/** Closes the layer opened last. Returns false when nothing is open. */
export function closeTopLayer(): boolean {
  const close = openLayers[openLayers.length - 1];
  close?.();
  return Boolean(close);
}

/** Lets Esc close this dialog, menu or popover before it closes the overlay itself. */
export function useEscapeClose(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    const close = (): void => onCloseRef.current();
    openLayers.push(close);
    return () => {
      openLayers.splice(openLayers.indexOf(close), 1);
    };
  }, [isOpen]);
}
