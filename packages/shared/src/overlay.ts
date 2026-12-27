import { z } from 'zod';

/** What the overlay window is currently showing. */
export type OverlayMode = 'passive' | 'open';

export const RectSchema = z.object({
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type Rect = z.infer<typeof RectSchema>;

/** Frame name that marks the one window the renderer may open. */
export const CHAT_WINDOW_NAME = 'echo-chat';
export const CHAT_WINDOW_MIN_WIDTH = 360;
export const CHAT_WINDOW_MIN_HEIGHT = 360;
const CHAT_WINDOW_DEFAULT = { width: 420, height: 560, margin: 24 };

export const DEFAULT_OVERLAY_HOTKEY = 'Alt+E';
export const OVERLAY_WIDGET_MARGIN = 12;
export const OVERLAY_WIDGET_MAX_WIDTH = 360;
export const OVERLAY_WIDGET_MAX_HEIGHT = 900;

const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Super'] as const;
type Modifier = (typeof MODIFIERS)[number];

const KEY_PATTERN =
  /^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Tab|Insert|Delete|Home|End|PageUp|PageDown|Up|Down|Left|Right)$/;

// Shift+Tab is Steam's overlay; the others belong to Windows.
const RESERVED_HOTKEYS = new Set(['Shift+Tab', 'Alt+Tab', 'Alt+Shift+Tab', 'Alt+F4', 'Alt+Space']);

/**
 * Returns the hotkey in Electron accelerator form with modifiers in a fixed order,
 * or null when it is not one Echo should register.
 */
export function normalizeOverlayHotkey(input: string): string | null {
  const parts = input.split('+');
  const key = parts.pop() ?? '';
  if (!KEY_PATTERN.test(key)) return null;
  if (!parts.every((p): p is Modifier => (MODIFIERS as readonly string[]).includes(p))) return null;
  if (new Set(parts).size !== parts.length) return null;

  // A bare key, or Shift plus a character, would be taken away from normal typing.
  const isFunctionKey = /^F\d+$/.test(key);
  const hasStrongModifier = parts.some((p) => p !== 'Shift');
  if (!isFunctionKey && !hasStrongModifier) return null;

  const hotkey = [...MODIFIERS.filter((m) => parts.includes(m)), key].join('+');
  return RESERVED_HOTKEYS.has(hotkey) ? null : hotkey;
}

export interface HotkeyEventLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** Converts a keydown event to a hotkey; null while only modifiers are held or if unusable. */
export function hotkeyFromKeyEvent(event: HotkeyEventLike): string | null {
  const key = event.code.replace(/^(Key|Digit|Arrow)/, '');
  const modifiers = [
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    event.metaKey && 'Super',
  ].filter(Boolean);
  return normalizeOverlayHotkey([...modifiers, key].join('+'));
}

export const OverlayPlacementSchema = z.object({
  edge: z.enum(['left', 'right']),
  /** Vertical position of the widget's centre as a fraction of the screen height. */
  y: z.number().min(0).max(1),
});
export type OverlayPlacement = z.infer<typeof OverlayPlacementSchema>;

export const DEFAULT_OVERLAY_PLACEMENT: OverlayPlacement = { edge: 'left', y: 0.35 };

/** Zero in either dimension means there is nothing to show. */
export const OverlayWidgetSizeSchema = z.object({
  width: z.number().int().min(0).max(OVERLAY_WIDGET_MAX_WIDTH),
  height: z.number().int().min(0).max(OVERLAY_WIDGET_MAX_HEIGHT),
});
export type OverlayWidgetSize = z.infer<typeof OverlayWidgetSizeSchema>;

export const OverlaySettingsSchema = z.object({
  hotkey: z
    .string()
    .refine((value) => normalizeOverlayHotkey(value) === value)
    .catch(DEFAULT_OVERLAY_HOTKEY),
  placement: OverlayPlacementSchema.catch(DEFAULT_OVERLAY_PLACEMENT),
  displayId: z.number().nullable().catch(null),
  introSeen: z.boolean().catch(false),
  /** Last place of the detached chat window. */
  chatWindow: RectSchema.nullable().catch(null),
});
export type OverlaySettings = z.infer<typeof OverlaySettingsSchema>;

export interface OverlayState {
  mode: OverlayMode;
  hotkey: string;
  /** False when another application already owns the hotkey. */
  hotkeyRegistered: boolean;
  placement: OverlayPlacement;
  introSeen: boolean;
}

/** Places the widget on a screen, always fully inside it. */
export function computeWidgetBounds(
  placement: OverlayPlacement,
  size: OverlayWidgetSize,
  area: Rect,
): Rect {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  const marginX = Math.min(OVERLAY_WIDGET_MARGIN, area.width - width);
  const marginY = Math.min(OVERLAY_WIDGET_MARGIN, (area.height - height) / 2);
  const x = placement.edge === 'left' ? marginX : area.width - width - marginX;
  const y = Math.min(
    Math.max(placement.y * area.height - height / 2, marginY),
    area.height - height - marginY,
  );
  return { x: Math.round(area.x + x), y: Math.round(area.y + y), width, height };
}

/** Reopens the chat window where it was left, always fully inside the screen area. */
export function computeChatWindowBounds(saved: Rect | null, area: Rect): Rect {
  const { margin } = CHAT_WINDOW_DEFAULT;
  const width = Math.min(
    Math.max(saved?.width ?? CHAT_WINDOW_DEFAULT.width, CHAT_WINDOW_MIN_WIDTH),
    area.width,
  );
  const height = Math.min(
    Math.max(saved?.height ?? CHAT_WINDOW_DEFAULT.height, CHAT_WINDOW_MIN_HEIGHT),
    area.height,
  );
  const x = saved?.x ?? area.x + area.width - width - margin;
  const y = saved?.y ?? area.y + (area.height - height) / 2;
  return {
    x: Math.round(Math.min(Math.max(x, area.x), area.x + area.width - width)),
    y: Math.round(Math.min(Math.max(y, area.y), area.y + area.height - height)),
    width,
    height,
  };
}

/** Snaps a dropped widget to the nearest side edge. */
export function placementFromDrop(
  centre: { x: number; y: number },
  area: { width: number; height: number },
): OverlayPlacement {
  return {
    edge: centre.x < area.width / 2 ? 'left' : 'right',
    y: Math.min(1, Math.max(0, centre.y / area.height)),
  };
}
