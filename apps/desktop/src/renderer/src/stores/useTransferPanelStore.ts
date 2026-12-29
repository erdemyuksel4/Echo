import { create } from 'zustand';

/** `auto`: opened by a request, and gone again when all of them are answered. */
type Mode = 'closed' | 'auto' | 'open';

export const useTransferPanelStore = create<{ mode: Mode }>(() => ({ mode: 'closed' }));

export const setTransferPanel = (mode: Mode): void => useTransferPanelStore.setState({ mode });

/** Somebody waits for an answer. Closed by hand, it only opens again for the next first one. */
export function showFirstRequest(waiting: number): void {
  if (waiting === 1 && useTransferPanelStore.getState().mode === 'closed') setTransferPanel('auto');
}
