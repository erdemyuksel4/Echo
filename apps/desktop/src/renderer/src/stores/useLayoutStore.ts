import { create } from 'zustand';
import {
  APP_WINDOW_LAYOUT,
  DEFAULT_PANEL_LAYOUT,
  moveSlot,
  parsePanelLayout,
  resizeSlot,
  resizeSlotByEdge,
  type DropTarget,
  type PanelLayout,
  type SlotId,
  type SlotSize,
} from '@echo/shared';

/** The overlay and the ordinary window each keep a layout of their own. */
const OVERLAY = { key: 'echo_panel_layout', initial: DEFAULT_PANEL_LAYOUT };
const APP_WINDOW = { key: 'echo_panel_layout_window', initial: APP_WINDOW_LAYOUT };
let current = OVERLAY;

function load(): PanelLayout {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(current.key) ?? 'null');
    return parsePanelLayout(stored, current.initial);
  } catch {
    return current.initial;
  }
}

interface LayoutState {
  layout: PanelLayout;
  /** The panel being dragged and where it would go. */
  drag: { id: SlotId; target: DropTarget | null } | null;
  setDrag: (drag: LayoutState['drag']) => void;
  move: (id: SlotId, target: DropTarget) => void;
  resize: (id: SlotId, change: Partial<SlotSize>) => void;
  resizeByEdge: (id: SlotId, edge: 'width' | 'height', size: number, width: number) => void;
  reset: () => void;
}

export const useLayoutStore = create<LayoutState>((set) => ({
  layout: load(),
  drag: null,
  setDrag: (drag) => set({ drag }),
  move: (id, target) => set((state) => ({ layout: moveSlot(state.layout, id, target) })),
  resize: (id, change) => set((state) => ({ layout: resizeSlot(state.layout, id, change) })),
  resizeByEdge: (id, edge, size, width) =>
    set((state) => ({ layout: resizeSlotByEdge(state.layout, id, edge, size, width) })),
  reset: () => set({ layout: current.initial }),
}));

/** Which of the two Echo is does not change while it runs. */
export function switchToWindowLayout(): void {
  if (current === APP_WINDOW) return;
  current = APP_WINDOW;
  useLayoutStore.setState({ layout: load() });
}

let timer: ReturnType<typeof setTimeout> | undefined;
useLayoutStore.subscribe((state, before) => {
  if (state.layout === before.layout) return;
  clearTimeout(timer);
  // Resizing changes the layout with every movement of the pointer.
  timer = setTimeout(() => {
    localStorage.setItem(current.key, JSON.stringify(useLayoutStore.getState().layout));
  }, 200);
});
