import { z } from 'zod';
import type { PanelId } from './panels';

/** Places in the main window. The chat, voice room and inbox take turns in `main`. */
export const SLOT_IDS = ['servers', 'channels', 'main', 'members'] as const;
export const SlotIdSchema = z.enum(SLOT_IDS);
export type SlotId = z.infer<typeof SlotIdSchema>;

/** flex: the size chosen by the person. fill: all the space left. minimal: the small form. */
export const PANEL_SIZE_MODES = ['flex', 'fill', 'minimal'] as const;
export type PanelSizeMode = (typeof PANEL_SIZE_MODES)[number];

export interface SlotSpec {
  title: string;
  width: number;
  minWidth: number;
  /** Width of the small form; the chat has none and only gets narrow. */
  compactWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
}

export const SLOTS: Record<SlotId, SlotSpec> = {
  servers: {
    title: 'Sunucular',
    width: 76,
    minWidth: 76,
    compactWidth: 76,
    maxWidth: 480,
    minHeight: 84,
    maxHeight: 2000,
  },
  channels: {
    title: 'Kanallar',
    width: 256,
    minWidth: 210,
    compactWidth: 76,
    maxWidth: 480,
    minHeight: 240,
    maxHeight: 2000,
  },
  main: {
    title: 'Sohbet ve ses',
    width: 892,
    minWidth: 360,
    compactWidth: 360,
    maxWidth: 2400,
    minHeight: 300,
    maxHeight: 2000,
  },
  members: {
    title: 'Üyeler',
    width: 240,
    minWidth: 180,
    compactWidth: 76,
    maxWidth: 440,
    minHeight: 160,
    maxHeight: 2000,
  },
};

const SlotSizeSchema = z.object({
  mode: z.enum(PANEL_SIZE_MODES),
  width: z.number().finite(),
  /** null lets the content decide. */
  height: z.number().finite().nullable(),
});
export type SlotSize = z.infer<typeof SlotSizeSchema>;

export interface PanelLayout {
  /** From left to right; the panels of a column from top to bottom. */
  columns: SlotId[][];
  sizes: Record<SlotId, SlotSize>;
}

export type DropSide = 'left' | 'right' | 'top' | 'bottom';
export interface DropTarget {
  id: SlotId;
  side: DropSide;
}

const PanelLayoutSchema = z.object({
  columns: z.array(z.array(SlotIdSchema)),
  sizes: z.object({
    servers: SlotSizeSchema,
    channels: SlotSizeSchema,
    main: SlotSizeSchema,
    members: SlotSizeSchema,
  }),
});

const defaultSize = (id: SlotId): SlotSize => ({
  mode: 'flex',
  width: SLOTS[id].width,
  height: null,
});

export const DEFAULT_PANEL_LAYOUT: PanelLayout = {
  columns: SLOT_IDS.map((id) => [id]),
  sizes: {
    servers: defaultSize('servers'),
    channels: defaultSize('channels'),
    main: defaultSize('main'),
    members: defaultSize('members'),
  },
};

const fullHeight = (id: SlotId, width: number): SlotSize => ({
  mode: 'flex',
  width,
  height: SLOTS[id].maxHeight,
});

/** For the ordinary window: every panel from top to bottom, and the chat takes what is left. */
export const APP_WINDOW_LAYOUT: PanelLayout = {
  columns: DEFAULT_PANEL_LAYOUT.columns,
  sizes: {
    servers: fullHeight('servers', 76),
    channels: fullHeight('channels', 224),
    // Starts narrow, so that the others keep their width in a small window.
    main: { mode: 'fill', width: SLOTS.main.minWidth, height: null },
    members: fullHeight('members', 254),
  },
};

export function slotOfPanel(id: PanelId): SlotId | null {
  if (id === 'stream') return null;
  return id === 'servers' || id === 'channels' || id === 'members' ? id : 'main';
}

const clamp = (value: number, min: number, max: number): number =>
  Math.round(Math.min(Math.max(value, min), max));

/** Changes one panel's size, always within its own limits. */
export function resizeSlot(
  layout: PanelLayout,
  id: SlotId,
  change: Partial<SlotSize>,
): PanelLayout {
  const next = { ...layout.sizes[id], ...change };
  const { minWidth, maxWidth, minHeight, maxHeight } = SLOTS[id];
  return {
    ...layout,
    sizes: {
      ...layout.sizes,
      [id]: {
        mode: next.mode,
        width: clamp(next.width, minWidth, maxWidth),
        height: next.height === null ? null : clamp(next.height, minHeight, maxHeight),
      },
    },
  };
}

/** A narrow panel without a small width of its own turns small below this height. */
const COMPACT_HEIGHT = 140;

/**
 * Resizes a panel by one of its edges. Squeezed past the middle between its smallest full size
 * and its small form it turns small, and pulled apart again it gets back to normal.
 */
export function resizeSlotByEdge(
  layout: PanelLayout,
  id: SlotId,
  edge: 'width' | 'height',
  size: number,
  /** Current width of the panel. */
  width: number,
): PanelLayout {
  const { minWidth, compactWidth } = SLOTS[id];
  if (edge === 'width') {
    if (compactWidth < minWidth && size < (compactWidth + minWidth) / 2) {
      return resizeSlot(layout, id, { mode: 'minimal' });
    }
    // The list of groups has the same width in both forms.
    if (compactWidth === minWidth && layout.sizes[id].mode === 'minimal' && size < minWidth * 1.5) {
      return layout;
    }
    return resizeSlot(layout, id, { mode: 'flex', width: size });
  }
  const isNarrow = compactWidth === minWidth && width < minWidth * 2;
  if (id === 'servers' && isNarrow && size < COMPACT_HEIGHT) {
    return resizeSlot(layout, id, { mode: 'minimal', height: null });
  }
  return resizeSlot(layout, id, { mode: 'flex', height: size });
}

/** Puts a panel beside, above or below another one. Its height was meant for the old place. */
export function moveSlot(layout: PanelLayout, id: SlotId, target: DropTarget): PanelLayout {
  if (target.id === id) return layout;
  const columns = layout.columns
    .map((column) => column.filter((other) => other !== id))
    .filter((column) => column.length > 0);
  const at = columns.findIndex((column) => column.includes(target.id));
  if (at === -1) return layout;
  if (target.side === 'left' || target.side === 'right') {
    columns.splice(target.side === 'left' ? at : at + 1, 0, [id]);
  } else {
    const column = [...columns[at]!];
    column.splice(column.indexOf(target.id) + (target.side === 'top' ? 0 : 1), 0, id);
    columns[at] = column;
  }
  return resizeSlot({ ...layout, columns }, id, { height: null });
}

/** Reads a stored layout. A panel must never be lost or shown twice, whatever was stored. */
export function parsePanelLayout(
  input: unknown,
  fallback: PanelLayout = DEFAULT_PANEL_LAYOUT,
): PanelLayout {
  const parsed = PanelLayoutSchema.safeParse(input);
  if (!parsed.success) return fallback;
  const seen = new Set<SlotId>();
  const columns = parsed.data.columns
    .map((column) => column.filter((id) => !seen.has(id) && seen.add(id)))
    .filter((column) => column.length > 0);
  for (const id of SLOT_IDS) if (!seen.has(id)) columns.push([id]);
  return SLOT_IDS.reduce<PanelLayout>((layout, id) => resizeSlot(layout, id, {}), {
    columns,
    sizes: parsed.data.sizes,
  });
}

export interface ColumnWidth {
  grows: boolean;
  shrinks: boolean;
  width: number;
  min: number;
  max: number;
}

/** An open thread lies beside the chat. */
export const THREAD_WIDTH = 340;
export const PANEL_GAP = 12;

/** A column is as wide as its widest panel, and one panel that fills makes it grow. */
export function columnWidth(
  layout: PanelLayout,
  column: SlotId[],
  /** Space for a thread, so that the chat keeps the width the person chose. */
  besideMain = 0,
): ColumnWidth {
  const sizes = column.map((id) => ({ spec: SLOTS[id], size: layout.sizes[id] }));
  const min = Math.max(
    ...sizes.map(({ spec, size }) => (size.mode === 'minimal' ? spec.compactWidth : spec.minWidth)),
  );
  const filling = sizes.filter(({ size }) => size.mode === 'fill');
  const width = Math.max(
    min,
    ...sizes.map(({ spec, size }, i) => {
      const own = size.mode === 'minimal' ? spec.compactWidth : size.width;
      return own + (column[i] === 'main' ? besideMain : 0);
    }),
  );
  return {
    grows: filling.length > 0,
    shrinks: sizes.some(({ size }) => size.mode !== 'minimal'),
    width,
    min,
    max: filling.length > 0 ? Math.max(min, ...filling.map(({ spec }) => spec.maxWidth)) : width,
  };
}

interface Box {
  id: SlotId;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const EDGE_SHARE = 0.25;

/** Where a dragged panel would go: the nearest panel, and the side the pointer is on. */
export function findDropTarget(boxes: Box[], point: { x: number; y: number }): DropTarget | null {
  const distance = (box: Box): number =>
    Math.hypot(
      Math.max(box.left - point.x, 0, point.x - box.right),
      Math.max(box.top - point.y, 0, point.y - box.bottom),
    );
  const [box] = [...boxes].sort((a, b) => distance(a) - distance(b));
  if (!box) return null;
  const isBeside = point.x < box.left || point.x > box.right;
  const share = (point.y - box.top) / (box.bottom - box.top);
  if (!isBeside && share < EDGE_SHARE) return { id: box.id, side: 'top' };
  if (!isBeside && share > 1 - EDGE_SHARE) return { id: box.id, side: 'bottom' };
  return { id: box.id, side: point.x < (box.left + box.right) / 2 ? 'left' : 'right' };
}
