import { create } from 'zustand';

export interface MessagePopup {
  id: number;
  title: string;
  body: string;
}

const SHOWN_MS = 6000;
const MAX_POPUPS = 3;
let nextId = 1;

export const useMessagePopupStore = create<{ popups: MessagePopup[] }>(() => ({ popups: [] }));

/** Shows a message beside the widget for a few seconds; the oldest one makes room. */
export function showMessagePopup(title: string, body: string): void {
  const id = nextId++;
  useMessagePopupStore.setState(({ popups }) => ({
    popups: [...popups, { id, title, body }].slice(-MAX_POPUPS),
  }));
  setTimeout(() => {
    useMessagePopupStore.setState(({ popups }) => ({ popups: popups.filter((p) => p.id !== id) }));
  }, SHOWN_MS);
}

export const clearMessagePopups = (): void => useMessagePopupStore.setState({ popups: [] });
