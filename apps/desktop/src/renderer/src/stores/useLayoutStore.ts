import { create } from 'zustand';
import {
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

const STORAGE_KEY = 'echo_panel_layout';

function load(): PanelLayout {
  try {
    return parsePanelLayout(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_PANEL_LAYOUT;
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
  reset: () => set({ layout: DEFAULT_PANEL_LAYOUT }),
}));

let timer: ReturnType<typeof setTimeout> | undefined;
useLayoutStore.subscribe((state, before) => {
  if (state.layout === before.layout) return;
  clearTimeout(timer);
  // Resizing changes the layout with every movement of the pointer.
  timer = setTimeout(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useLayoutStore.getState().layout));
  }, 200);
});
