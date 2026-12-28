import { z } from 'zod';
import type { Rect } from './overlay';

/** The parts of the overlay that can be moved into a window of their own. */
export const PANEL_IDS = [
  'servers',
  'channels',
  'members',
  'chat',
  'voice',
  'stream',
  'inbox',
] as const;
export const PanelIdSchema = z.enum(PANEL_IDS);
export type PanelId = z.infer<typeof PanelIdSchema>;

export interface PanelWindowSpec {
  title: string;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  /** Side of the screen where the window first appears. */
  side: 'left' | 'right';
}

export const PANEL_WINDOWS: Record<PanelId, PanelWindowSpec> = {
  servers: {
    title: 'Sunucular',
    width: 280,
    height: 220,
    minWidth: 256,
    minHeight: 160,
    side: 'left',
  },
  channels: {
    title: 'Kanallar',
    width: 300,
    height: 560,
    minWidth: 260,
    minHeight: 280,
    side: 'left',
  },
  members: {
    title: 'Üyeler',
    width: 280,
    height: 420,
    minWidth: 256,
    minHeight: 240,
    side: 'right',
  },
  chat: { title: 'Sohbet', width: 420, height: 560, minWidth: 360, minHeight: 360, side: 'right' },
  voice: {
    title: 'Ses odası',
    width: 640,
    height: 480,
    minWidth: 360,
    minHeight: 320,
    side: 'right',
  },
  stream: { title: 'Yayın', width: 520, height: 310, minWidth: 260, minHeight: 170, side: 'right' },
  inbox: {
    title: 'Gelen kutusu',
    width: 440,
    height: 480,
    minWidth: 340,
    minHeight: 280,
    side: 'right',
  },
};

const WINDOW_NAME_PREFIX = 'echo-panel-';
const WINDOW_MARGIN = 24;

/** Frame name of a panel's window. The main process opens no window with any other name. */
export const panelWindowName = (id: PanelId): string => WINDOW_NAME_PREFIX + id;

export function panelIdFromWindowName(name: string): PanelId | null {
  if (!name.startsWith(WINDOW_NAME_PREFIX)) return null;
  const parsed = PanelIdSchema.safeParse(name.slice(WINDOW_NAME_PREFIX.length));
  return parsed.success ? parsed.data : null;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Reopens a panel's window where it was left, always fully inside the screen area. */
export function computePanelBounds(id: PanelId, saved: Rect | null, area: Rect): Rect {
  const spec = PANEL_WINDOWS[id];
  const width = Math.min(Math.max(saved?.width ?? spec.width, spec.minWidth), area.width);
  const height = Math.min(Math.max(saved?.height ?? spec.height, spec.minHeight), area.height);
  const defaultX =
    spec.side === 'left' ? area.x + WINDOW_MARGIN : area.x + area.width - width - WINDOW_MARGIN;
  const x = saved?.x ?? defaultX;
  const y = saved?.y ?? area.y + (area.height - height) / 2;
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - width)),
    y: Math.round(clamp(y, area.y, area.y + area.height - height)),
    width,
    height,
  };
}
