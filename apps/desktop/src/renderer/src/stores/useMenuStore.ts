import type React from 'react';
import { create } from 'zustand';
import type { MenuItems, MenuPosition } from '../components/ui/ContextMenu';

interface OpenMenu {
  /** Tells one opening from the next, so the menu starts fresh. */
  id: number;
  host: Window;
  position: MenuPosition;
  title: string;
  items: MenuItems;
}

interface Toast {
  id: number;
  host: Window;
  text: string;
}

export const useMenuStore = create<{ menu: OpenMenu | null; toast: Toast | null }>(() => ({
  menu: null,
  toast: null,
}));

let lastId = 0;

/** Opens the app's right-click menu at the pointer, in the window that was clicked. */
export function openMenu(
  event: React.MouseEvent | MouseEvent,
  title: string,
  items: MenuItems,
): void {
  event.preventDefault();
  event.stopPropagation();
  const host = (event.target as Element).ownerDocument.defaultView ?? window;
  let position = { x: event.clientX, y: event.clientY };
  // The keyboard's menu key gives no pointer position.
  if (position.x === 0 && position.y === 0) {
    const box = (event.target as Element).getBoundingClientRect();
    position = { x: box.left + 8, y: box.bottom };
  }
  useMenuStore.setState({ menu: { id: ++lastId, host, position, title, items } });
}

export const closeMenu = (): void => useMenuStore.setState({ menu: null });

const MIN_TOAST_MS = 1600;
const READING_MS_PER_CHARACTER = 60;

/** A short notice, such as after copying something. Longer ones stay longer. */
export function showToast(text: string, host: Window = window): void {
  const id = ++lastId;
  useMenuStore.setState({ toast: { id, host, text } });
  setTimeout(
    () => {
      if (useMenuStore.getState().toast?.id === id) useMenuStore.setState({ toast: null });
    },
    Math.max(MIN_TOAST_MS, text.length * READING_MS_PER_CHARACTER),
  );
}
