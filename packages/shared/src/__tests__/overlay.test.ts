import { describe, expect, it } from 'vitest';
import {
  computeWidgetBounds,
  DEFAULT_OVERLAY_HOTKEY,
  DEFAULT_OVERLAY_PLACEMENT,
  createPressFilter,
  hotkeyFromKeyEvent,
  isHotkeyInUse,
  normalizeOverlayHotkey,
  OverlaySettingsSchema,
  parseOverlaySettings,
  OverlayWidgetSizeSchema,
  placementFromDrop,
} from '../overlay';

const keys = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };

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

  it('reads key events by physical key', () => {
    expect(hotkeyFromKeyEvent({ ...keys, altKey: true, code: 'KeyE' })).toBe('Alt+E');
    expect(hotkeyFromKeyEvent({ ...keys, ctrlKey: true, code: 'Digit1' })).toBe('Ctrl+1');
    expect(hotkeyFromKeyEvent({ ...keys, altKey: true, code: 'ArrowUp' })).toBe('Alt+Up');
    expect(hotkeyFromKeyEvent({ ...keys, altKey: true, code: 'AltLeft' })).toBeNull();
    expect(hotkeyFromKeyEvent({ ...keys, code: 'KeyE' })).toBeNull();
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
      shortcuts: { mute: null, deafen: null, camera: null, leave: null },
      placement: DEFAULT_OVERLAY_PLACEMENT,
      displayId: null,
      introSeen: true,
      clickThrough: true,
      panelWindows: noPlaces,
    });
  });

  it('refuses widget sizes that could cover the screen', () => {
    expect(OverlayWidgetSizeSchema.safeParse({ width: 4000, height: 100 }).success).toBe(false);
    expect(OverlayWidgetSizeSchema.safeParse({ width: 0, height: 0 }).success).toBe(true);
  });
});

describe('shortcuts', () => {
  const settings = OverlaySettingsSchema.parse({
    shortcuts: { mute: 'F9', deafen: 'M', camera: 'Alt+C' },
  });

  it('start unassigned and drop only the damaged key', () => {
    expect(settings.shortcuts).toEqual({ mute: 'F9', deafen: null, camera: 'Alt+C', leave: null });
  });

  it('act once while the key is held', () => {
    const isNewPress = createPressFilter();
    const times = [0, 500, 533, 566, 1100, 1133, 1800];
    expect(times.map(isNewPress)).toEqual([true, false, false, false, false, false, true]);
  });

  it('finds keys Echo already uses', () => {
    expect(isHotkeyInUse('F9', settings, 'deafen')).toBe(true);
    expect(isHotkeyInUse('F9', settings, 'open')).toBe(true);
    expect(isHotkeyInUse('Alt+E', settings, 'mute')).toBe(true);
    expect(isHotkeyInUse('Alt+1', settings, 'mute')).toBe(true);
    expect(isHotkeyInUse('F9', settings, 'mute')).toBe(false);
    expect(isHotkeyInUse('Alt+E', settings, 'open')).toBe(false);
    expect(isHotkeyInUse('F10', settings, 'mute')).toBe(false);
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
    expect(placementFromDrop({ x: 1500, y: 540 }, area)).toEqual({ edge: 'right', y: 0.5 });
    expect(placementFromDrop({ x: 10, y: -50 }, area)).toEqual({ edge: 'left', y: 0 });
  });
});
