import { describe, expect, it } from 'vitest';
import {
  computeWidgetBounds,
  DEFAULT_OVERLAY_HOTKEY,
  DEFAULT_OVERLAY_PLACEMENT,
  hotkeyFromKeyEvent,
  normalizeOverlayHotkey,
  OverlaySettingsSchema,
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

  it.each(['E', 'Shift+E', 'Space', 'Shift+Tab', 'Alt+F4', 'Alt', 'Alt+Alt+E', 'Alt+é', 'Foo+E', ''])(
    'rejects %j',
    (value) => {
      expect(normalizeOverlayHotkey(value)).toBeNull();
    },
  );

  it('reads key events by physical key', () => {
    expect(hotkeyFromKeyEvent({ ...keys, altKey: true, code: 'KeyE' })).toBe('Alt+E');
    expect(hotkeyFromKeyEvent({ ...keys, ctrlKey: true, code: 'Digit1' })).toBe('Ctrl+1');
    expect(hotkeyFromKeyEvent({ ...keys, altKey: true, code: 'ArrowUp' })).toBe('Alt+Up');
    expect(hotkeyFromKeyEvent({ ...keys, altKey: true, code: 'AltLeft' })).toBeNull();
    expect(hotkeyFromKeyEvent({ ...keys, code: 'KeyE' })).toBeNull();
  });
});

describe('overlay settings', () => {
  it('falls back per field when the stored file is damaged', () => {
    expect(
      OverlaySettingsSchema.parse({ hotkey: 'Shift+Tab', placement: { edge: 'top' }, introSeen: true }),
    ).toEqual({
      hotkey: DEFAULT_OVERLAY_HOTKEY,
      placement: DEFAULT_OVERLAY_PLACEMENT,
      displayId: null,
      introSeen: true,
    });
  });

  it('refuses widget sizes that could cover the screen', () => {
    expect(OverlayWidgetSizeSchema.safeParse({ width: 4000, height: 100 }).success).toBe(false);
    expect(OverlayWidgetSizeSchema.safeParse({ width: 0, height: 0 }).success).toBe(true);
  });
});

describe('overlay placement', () => {
  const area = { x: -1920, y: 0, width: 1920, height: 1080 };
  const size = { width: 200, height: 300 };

  it('stays inside a screen with a negative origin', () => {
    expect(computeWidgetBounds({ edge: 'left', y: 0 }, size, area)).toMatchObject({ x: -1908, y: 12 });
    expect(computeWidgetBounds({ edge: 'right', y: 1 }, size, area)).toMatchObject({ x: -212, y: 768 });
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
