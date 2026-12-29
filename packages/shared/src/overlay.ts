import { z } from 'zod';
import {
  acceleratorToCombo,
  comboToAccelerator,
  KeyBindingSchema,
  type KeyBinding,
} from './keyBinding';
import type { PanelId } from './panels';

/** What the overlay window is currently showing. */
export type OverlayMode = 'passive' | 'open';

export const RectSchema = z.object({
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type Rect = z.infer<typeof RectSchema>;

export const DEFAULT_OVERLAY_HOTKEY = 'Alt+E';
export const OVERLAY_WIDGET_MARGIN = 12;
/** Height of the widget with three people, whose middle is the saved position. */
const TYPICAL_WIDGET_HEIGHT = 128;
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

/** The form in which Windows can reserve a combination for Echo, where that is possible. */
export function reservableHotkey(combo: string): string | null {
  const accelerator = comboToAccelerator(combo);
  return accelerator && normalizeOverlayHotkey(accelerator);
}

/** Combinations that already mean something to Windows or Steam. */
export function isReservedCombo(combo: string): boolean {
  return RESERVED_HOTKEYS.has(comboToAccelerator(combo) ?? '');
}

/** What a person can put on a key of their own choice. Nothing is assigned at first. */
export const SHORTCUT_ACTIONS = [
  'mute',
  'pushToMute',
  'deafen',
  'inputMode',
  'camera',
  'joinVoice',
  'leave',
  'back',
  'forward',
] as const;
export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number];
export type ShortcutKeys = Record<ShortcutAction, KeyBinding | null>;
export const ShortcutActionSchema = z.enum(SHORTCUT_ACTIONS);

/**
 * `duplicate`: Echo already uses the key. `taken`: another program owns it. `unsupported`: it
 * only works with the key helper, which does not run.
 */
export type HotkeyResult = 'ok' | 'invalid' | 'duplicate' | 'taken' | 'unsupported';

/** Windows repeats a held key after 250 to 500 ms by default, then about every 33 ms. */
const KEY_REPEAT_GAP_MS = 600;

/** Tells presses from the repeats of a held key; every repeat keeps the key counted as held. */
export function createPressFilter(): (now: number) => boolean {
  let last = -Infinity;
  return (now) => {
    const isNewPress = now - last >= KEY_REPEAT_GAP_MS;
    last = now;
    return isNewPress;
  };
}

/** Alt+1, 2 and 3 switch views while the panels are open; so do the bare digits. */
const VIEW_COMBOS = ['Alt+Digit1', 'Alt+Digit2', 'Alt+Digit3'];
const BARE_VIEW_COMBOS = ['Digit1', 'Digit2', 'Digit3'];

/** True when the combination already does something else in Echo. */
export function isComboInUse(
  combo: string,
  settings: Pick<OverlaySettings, 'hotkey' | 'openKey' | 'shortcuts'>,
  target: ShortcutAction | 'open',
): boolean {
  if (VIEW_COMBOS.includes(combo)) return true;
  // The key that opens Echo would close it again instead of switching the view.
  if (target === 'open' && BARE_VIEW_COMBOS.includes(combo)) return true;
  const openCombo = settings.openKey?.combo ?? acceleratorToCombo(settings.hotkey);
  if (target !== 'open' && openCombo === combo) return true;
  return SHORTCUT_ACTIONS.some((a) => a !== target && settings.shortcuts[a]?.combo === combo);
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

/** Up to v0.1.79 a shortcut was stored as text such as "Ctrl+M". */
const ShortcutKeySchema = z
  .preprocess(
    (value) =>
      typeof value === 'string' ? { combo: acceleratorToCombo(value), label: value } : value,
    KeyBindingSchema.nullable(),
  )
  .catch(null);

const ShortcutKeysSchema = z.object({
  mute: ShortcutKeySchema,
  pushToMute: ShortcutKeySchema,
  deafen: ShortcutKeySchema,
  inputMode: ShortcutKeySchema,
  camera: ShortcutKeySchema,
  joinVoice: ShortcutKeySchema,
  leave: ShortcutKeySchema,
  back: ShortcutKeySchema,
  forward: ShortcutKeySchema,
});
export const NO_SHORTCUTS: ShortcutKeys = ShortcutKeysSchema.parse({});

/** Where the window was, for people who use Echo as an ordinary window. */
export const AppWindowPlaceSchema = z.object({ bounds: RectSchema, isMaximized: z.boolean() });
export type AppWindowPlace = z.infer<typeof AppWindowPlaceSchema>;

const APP_WINDOW_SIZE = { width: 1360, height: 820 };

/** The last place, moved back onto the screen if that has become smaller. */
export function computeAppWindowBounds(saved: Rect | null, area: Rect): Rect {
  const width = Math.min(saved?.width ?? APP_WINDOW_SIZE.width, area.width);
  const height = Math.min(saved?.height ?? APP_WINDOW_SIZE.height, area.height);
  const x = saved?.x ?? area.x + Math.round((area.width - width) / 2);
  const y = saved?.y ?? area.y + Math.round((area.height - height) / 2);
  return {
    x: Math.min(Math.max(x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(y, area.y), area.y + area.height - height),
    width,
    height,
  };
}

const PanelPlaceSchema = RectSchema.nullable().catch(null);
const PanelPlacesSchema = z.object({
  servers: PanelPlaceSchema,
  channels: PanelPlaceSchema,
  members: PanelPlaceSchema,
  chat: PanelPlaceSchema,
  voice: PanelPlaceSchema,
  stream: PanelPlaceSchema,
  inbox: PanelPlaceSchema,
});
const NO_PANEL_PLACES: Record<PanelId, Rect | null> = PanelPlacesSchema.parse({});

export const OverlaySettingsSchema = z.object({
  /** Opens Echo and is reserved with Windows. With an openKey it only waits as a fallback. */
  hotkey: z
    .string()
    .refine((value) => normalizeOverlayHotkey(value) === value)
    .catch(DEFAULT_OVERLAY_HOTKEY),
  /** Opens Echo through the key helper: a key or mouse button Windows cannot reserve. */
  openKey: KeyBindingSchema.refine(({ combo }) => !isReservedCombo(combo))
    .nullable()
    .catch(null),
  shortcuts: ShortcutKeysSchema.catch(NO_SHORTCUTS),
  placement: OverlayPlacementSchema.catch(DEFAULT_OVERLAY_PLACEMENT),
  displayId: z.number().nullable().catch(null),
  introSeen: z.boolean().catch(false),
  /** Clicks on empty places of the open overlay reach the application behind it. */
  clickThrough: z.boolean().catch(true),
  /** A button in the taskbar while Echo lies over other programs. */
  showInTaskbar: z.boolean().catch(true),
  /** An ordinary window with a taskbar button instead of panels over everything. */
  isAppWindow: z.boolean().catch(false),
  appWindowPlace: AppWindowPlaceSchema.nullable().catch(null),
  /** Last place of each detached panel. */
  panelWindows: PanelPlacesSchema.catch(NO_PANEL_PLACES),
});
export type OverlaySettings = z.infer<typeof OverlaySettingsSchema>;

/** Reads the settings file. Up to v0.1.78 only the chat had a window, stored on its own. */
export function parseOverlaySettings(raw: unknown): OverlaySettings {
  const stored = z.record(z.unknown()).catch({}).parse(raw);
  const settings = OverlaySettingsSchema.parse(stored);
  if (stored.panelWindows !== undefined) return settings;
  const chat = PanelPlaceSchema.parse(stored.chatWindow);
  return { ...settings, panelWindows: { ...settings.panelWindows, chat } };
}

export interface OverlayState {
  mode: OverlayMode;
  /** The key that opens Echo right now, as shown to the person. */
  hotkey: string;
  /** Set while that key comes from the key helper. */
  openKey: KeyBinding | null;
  /** False when another application already owns the hotkey. */
  hotkeyRegistered: boolean;
  shortcuts: ShortcutKeys;
  /** Assigned shortcuts that do not work: another application owns them, or no helper runs. */
  unavailableShortcuts: ShortcutAction[];
  /** Any key can be used, and it still reaches the active program. */
  hasKeyHelper: boolean;
  placement: OverlayPlacement;
  introSeen: boolean;
  clickThrough: boolean;
  showInTaskbar: boolean;
  /** Then the panels are always shown, and `open` means that the window has the focus. */
  isAppWindow: boolean;
}

/** Places the widget on a screen, always fully inside it. */
/**
 * The first row stays where it was put and the widget grows downwards, however many people and
 * messages it shows. Only at the bottom of the screen does it have to move up.
 */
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
    Math.max(placement.y * area.height - TYPICAL_WIDGET_HEIGHT / 2, marginY),
    area.height - height - marginY,
  );
  return { x: Math.round(area.x + x), y: Math.round(area.y + y), width, height };
}

/** Snaps a dropped widget to the nearest side edge. */
export function placementFromDrop(
  dropped: { x: number; y: number; width: number },
  area: { width: number; height: number },
): OverlayPlacement {
  return {
    edge: dropped.x + dropped.width / 2 < area.width / 2 ? 'left' : 'right',
    y: Math.min(1, Math.max(0, (dropped.y + TYPICAL_WIDGET_HEIGHT / 2) / area.height)),
  };
}
