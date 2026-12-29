import { describe, expect, it } from 'vitest';
import {
  computeAppWindowBounds,
  computeWidgetBounds,
  DEFAULT_OVERLAY_HOTKEY,
  DEFAULT_OVERLAY_PLACEMENT,
  createPressFilter,
  isComboInUse,
  NO_SHORTCUTS,
  isReservedCombo,
  normalizeOverlayHotkey,
  OverlaySettingsSchema,
  parseOverlaySettings,
  OverlayWidgetSizeSchema,
  placementFromDrop,
  reservableHotkey,
} from '../overlay';

describe('overlay hotkey', () => {
  it('accepts the default and orders modifiers', () => {
    expect(normalizeOverlayHotkey(DEFAULT_OVERLAY_HOTKEY)).toBe('Alt+E');
    expect(normalizeOverlayHotkey('Shift+Ctrl+K')).toBe('Ctrl+Shift+K');
    expect(normalizeOverlayHotkey('F8')).toBe('F8');
  });

  it.each([
    'E',
    'Shift+E',
    'Space',
    'Shift+Tab',
    'Alt+F4',
    'Alt',
    'Alt+Alt+E',
    'Alt+é',
    'Foo+E',
    '',
  ])('rejects %j', (value) => {
    expect(normalizeOverlayHotkey(value)).toBeNull();
  });
});

describe('overlay settings', () => {
  const noPlaces = {
    servers: null,
    channels: null,
    members: null,
    chat: null,
    voice: null,
    stream: null,
    inbox: null,
  };
  const place = { x: 5, y: 6, width: 500, height: 600 };

  it('keeps the place of the chat window from older versions', () => {
    expect(parseOverlaySettings({ hotkey: 'F8', chatWindow: place })).toMatchObject({
      hotkey: 'F8',
      panelWindows: { ...noPlaces, chat: place },
    });
  });

  it('drops only the damaged place', () => {
    const panelWindows = { voice: place, chat: { x: 'a' } };
    expect(parseOverlaySettings({ panelWindows, chatWindow: place }).panelWindows).toEqual({
      ...noPlaces,
      voice: place,
    });
    expect(parseOverlaySettings(null).panelWindows).toEqual(noPlaces);
  });

  it('falls back per field when the stored file is damaged', () => {
    expect(
      OverlaySettingsSchema.parse({
        hotkey: 'Shift+Tab',
        placement: { edge: 'top' },
        introSeen: true,
      }),
    ).toEqual({
      hotkey: DEFAULT_OVERLAY_HOTKEY,
      openKey: null,
      shortcuts: NO_SHORTCUTS,
      placement: DEFAULT_OVERLAY_PLACEMENT,
      displayId: null,
      introSeen: true,
      clickThrough: true,
      showInTaskbar: true,
      isAppWindow: false,
      appWindowPlace: null,
      panelWindows: noPlaces,
    });
  });

  it('refuses widget sizes that could cover the screen', () => {
    expect(OverlayWidgetSizeSchema.safeParse({ width: 4000, height: 100 }).success).toBe(false);
    expect(OverlayWidgetSizeSchema.safeParse({ width: 0, height: 0 }).success).toBe(true);
  });
});

describe('ordinary window', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it('starts in the middle and comes back where it was', () => {
    expect(computeAppWindowBounds(null, screen)).toEqual({
      x: 280,
      y: 110,
      width: 1360,
      height: 820,
    });
    const place = { x: 40, y: 60, width: 1000, height: 700 };
    expect(computeAppWindowBounds(place, screen)).toEqual(place);
  });

  it('stays reachable on a smaller screen', () => {
    const small = { x: 0, y: 0, width: 1280, height: 680 };
    const place = { x: 1500, y: -200, width: 1360, height: 400 };
    expect(computeAppWindowBounds(place, small)).toEqual({ x: 0, y: 0, width: 1280, height: 400 });
  });
});

describe('shortcuts', () => {
  const minus = { combo: 'Equal', label: '-' };
  const settings = OverlaySettingsSchema.parse({
    shortcuts: { mute: minus, deafen: { combo: 'Nope', label: 'x' }, camera: 'Alt+C' },
  });

  it('start unassigned, drop only a damaged key and keep those of older versions', () => {
    expect(settings.shortcuts).toEqual({
      ...NO_SHORTCUTS,
      mute: minus,
      camera: { combo: 'Alt+KeyC', label: 'Alt+C' },
    });
  });

  it('act once while the key is held', () => {
    const isNewPress = createPressFilter();
    const times = [0, 500, 533, 566, 1100, 1133, 1800];
    expect(times.map(isNewPress)).toEqual([true, false, false, false, false, false, true]);
  });

  it('finds keys Echo already uses', () => {
    expect(isComboInUse('Equal', settings, 'deafen')).toBe(true);
    expect(isComboInUse('Equal', settings, 'open')).toBe(true);
    expect(isComboInUse('Alt+KeyE', settings, 'mute')).toBe(true);
    expect(isComboInUse('Alt+Digit1', settings, 'mute')).toBe(true);
    expect(isComboInUse('Equal', settings, 'mute')).toBe(false);
    expect(isComboInUse('Alt+KeyE', settings, 'open')).toBe(false);
    expect(isComboInUse('F10', settings, 'mute')).toBe(false);
  });
});

describe('the key that opens Echo', () => {
  it('is reserved with Windows only where that is possible', () => {
    expect(reservableHotkey('Alt+KeyQ')).toBe('Alt+Q');
    expect(reservableHotkey('F8')).toBe('F8');
    for (const combo of ['Backquote', 'Alt+Backquote', 'KeyQ', 'Mouse4', 'Ctrl+Mouse5']) {
      expect(reservableHotkey(combo)).toBeNull();
      expect(isReservedCombo(combo)).toBe(false);
    }
    expect(['Alt+F4', 'Alt+Tab', 'Shift+Tab'].every(isReservedCombo)).toBe(true);
  });

  it('is stored next to the hotkey it falls back to', () => {
    const openKey = { combo: 'Backquote', label: '"' };
    expect(parseOverlaySettings({ hotkey: 'F8', openKey })).toMatchObject({
      hotkey: 'F8',
      openKey,
    });
    for (const combo of ['Alt+F4', 'Nope']) {
      expect(parseOverlaySettings({ openKey: { combo, label: 'x' } }).openKey).toBeNull();
    }
  });

  it('cannot be shared with another action or a view key', () => {
    const settings = parseOverlaySettings({ openKey: { combo: 'Backquote', label: '"' } });
    expect(isComboInUse('Backquote', settings, 'mute')).toBe(true);
    expect(isComboInUse('Backquote', settings, 'open')).toBe(false);
    expect(isComboInUse('Digit1', settings, 'open')).toBe(true);
    expect(isComboInUse('Digit1', settings, 'mute')).toBe(false);
  });
});

describe('overlay placement', () => {
  const area = { x: -1920, y: 0, width: 1920, height: 1080 };
  const size = { width: 200, height: 300 };

  it('stays inside a screen with a negative origin', () => {
    expect(computeWidgetBounds({ edge: 'left', y: 0 }, size, area)).toMatchObject({
      x: -1908,
      y: 12,
    });
    expect(computeWidgetBounds({ edge: 'right', y: 1 }, size, area)).toMatchObject({
      x: -212,
      y: 768,
    });
  });

  it('shrinks to screens smaller than the widget', () => {
    const tiny = { x: 0, y: 0, width: 150, height: 200 };
    expect(computeWidgetBounds({ edge: 'right', y: 0.5 }, size, tiny)).toEqual(tiny);
  });

  it('snaps a drop to the nearest edge', () => {
    expect(placementFromDrop({ x: 1500, y: 476, width: 200 }, area)).toEqual({
      edge: 'right',
      y: 0.5,
    });
    expect(placementFromDrop({ x: 10, y: -90, width: 200 }, area)).toEqual({ edge: 'left', y: 0 });
  });

  it('keeps its first row in place, however much it shows', () => {
    const top = (height: number): number =>
      computeWidgetBounds({ edge: 'left', y: 0.5 }, { width: 200, height }, area).y;
    expect([44, 128, 380].map(top)).toEqual([476, 476, 476]);
    expect(top(700)).toBe(1080 - 700 - 12);
  });

  it('stays exactly where it was dropped', () => {
    for (const height of [44, 380]) {
      const placement = placementFromDrop({ x: 12, y: 300, width: 200 }, area);
      expect(computeWidgetBounds(placement, { width: 200, height }, area).y).toBe(300);
    }
  });
});
