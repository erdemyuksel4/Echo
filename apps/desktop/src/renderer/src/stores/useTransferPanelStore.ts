import { create } from 'zustand';

/** `auto`: opened by a request, and gone again when all of them are answered. */
type Mode = 'closed' | 'auto' | 'open';

interface TransferPanelState {
  mode: Mode;
  /** The button in the chat's corner that the window hangs from, while there is one. */
  anchor: HTMLElement | null;
}

export const useTransferPanelStore = create<TransferPanelState>(() => ({
  mode: 'closed',
  anchor: null,
}));

export const setTransferPanel = (mode: Mode): void => useTransferPanelStore.setState({ mode });

/** A ref for the button; it forgets the button only when no newer one has taken its place. */
export function anchorTransferPanel(button: HTMLElement | null): () => void {
  useTransferPanelStore.setState({ anchor: button });
  return () => {
    if (useTransferPanelStore.getState().anchor === button) {
      useTransferPanelStore.setState({ anchor: null });
    }
  };
}

/** Somebody waits for an answer. Closed by hand, it only opens again for the next first one. */
export function showFirstRequest(waiting: number): void {
  if (waiting === 1 && useTransferPanelStore.getState().mode === 'closed') setTransferPanel('auto');
}
