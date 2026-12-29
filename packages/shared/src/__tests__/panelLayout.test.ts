import { describe, expect, it } from 'vitest';
import {
  columnWidth,
  APP_WINDOW_LAYOUT,
  DEFAULT_PANEL_LAYOUT as START,
  findDropTarget,
  moveSlot,
  parsePanelLayout,
  resizeSlot,
  resizeSlotByEdge,
  SLOT_IDS,
  SLOTS,
} from '../panelLayout';

describe('panel layout', () => {
  it('moves a panel beside or below another one', () => {
    const right = moveSlot(START, 'servers', { id: 'members', side: 'right' });
    expect(right.columns).toEqual([['channels'], ['main'], ['members'], ['servers']]);
    const below = moveSlot(START, 'members', { id: 'channels', side: 'bottom' });
    expect(below.columns).toEqual([['servers'], ['channels', 'members'], ['main']]);
    const above = moveSlot(below, 'servers', { id: 'members', side: 'top' });
    expect(above.columns).toEqual([['channels', 'servers', 'members'], ['main']]);
    expect(moveSlot(below, 'members', { id: 'members', side: 'left' })).toBe(below);
    const tall = resizeSlot(START, 'servers', { height: 500 });
    expect(moveSlot(tall, 'servers', { id: 'main', side: 'top' }).sizes.servers.height).toBeNull();
  });

  it('keeps every panel within its own limits', () => {
    for (const id of SLOT_IDS) {
      const small = resizeSlot(START, id, { width: 1, height: 1 }).sizes[id];
      expect(small).toMatchObject({ width: SLOTS[id].minWidth, height: SLOTS[id].minHeight });
      const large = resizeSlot(START, id, { width: 1e6, height: 1e6 }).sizes[id];
      expect(large).toMatchObject({ width: SLOTS[id].maxWidth, height: SLOTS[id].maxHeight });
    }
  });

  it('turns the modes into widths', () => {
    expect(columnWidth(START, ['channels'])).toMatchObject({ grows: false, width: 256 });
    const minimal = resizeSlot(START, 'channels', { mode: 'minimal' });
    expect(columnWidth(minimal, ['channels'])).toMatchObject({ width: 76, shrinks: false });
    const fill = resizeSlot(START, 'members', { mode: 'fill' });
    expect(columnWidth(fill, ['channels', 'members'])).toMatchObject({ grows: true, max: 440 });
  });

  it('makes room for a thread beside the chat only', () => {
    expect(columnWidth(START, ['main'], 396)).toMatchObject({ width: 892 + 396, max: 892 + 396 });
    expect(columnWidth(START, ['members'], 396)).toMatchObject({ width: 240 });
  });

  it('turns a squeezed panel small and a pulled one back to normal', () => {
    const small = resizeSlotByEdge(START, 'members', 'width', 100, 240);
    expect(small.sizes.members).toMatchObject({ mode: 'minimal', width: 240 });
    expect(resizeSlotByEdge(small, 'members', 'width', 110, 76).sizes.members.mode).toBe('minimal');
    const back = resizeSlotByEdge(small, 'members', 'width', 140, 76);
    expect(back.sizes.members).toMatchObject({ mode: 'flex', width: 180 });
    expect(resizeSlotByEdge(START, 'main', 'width', 10, 892).sizes.main.mode).toBe('flex');
  });

  it('squeezes the list of groups from below, but not while it is a wide bar', () => {
    const small = resizeSlotByEdge(START, 'servers', 'height', 100, 76);
    expect(small.sizes.servers.mode).toBe('minimal');
    expect(resizeSlotByEdge(small, 'servers', 'width', 80, 76)).toBe(small);
    expect(resizeSlotByEdge(small, 'servers', 'height', 300, 76).sizes.servers).toMatchObject({
      mode: 'flex',
      height: 300,
    });
    expect(resizeSlotByEdge(START, 'servers', 'height', 100, 600).sizes.servers.mode).toBe('flex');
  });

  it('repairs what was stored', () => {
    expect(parsePanelLayout(null)).toEqual(START);
    expect(parsePanelLayout({ columns: [['x']] })).toEqual(START);
    const odd = parsePanelLayout({
      columns: [['main', 'main'], [], ['servers']],
      sizes: { ...START.sizes, main: { mode: 'fill', width: 9e9, height: -4 } },
    });
    expect(odd.columns).toEqual([['main'], ['servers'], ['channels'], ['members']]);
    expect(odd.sizes.main).toEqual({ mode: 'fill', width: 2400, height: 300 });
  });

  it('has a layout of its own for the ordinary window', () => {
    expect(parsePanelLayout(null, APP_WINDOW_LAYOUT)).toEqual(APP_WINDOW_LAYOUT);
    // It is within the limits, so storing it changes nothing.
    expect(parsePanelLayout(structuredClone(APP_WINDOW_LAYOUT))).toEqual(APP_WINDOW_LAYOUT);
    const grows = APP_WINDOW_LAYOUT.columns.map((c) => columnWidth(APP_WINDOW_LAYOUT, c).grows);
    expect(grows).toEqual([false, false, true, false]);
  });

  it('finds the side a panel is dropped on', () => {
    const boxes = [
      { id: 'channels' as const, left: 0, top: 0, right: 200, bottom: 400 },
      { id: 'main' as const, left: 212, top: 0, right: 900, bottom: 400 },
    ];
    expect(findDropTarget(boxes, { x: 20, y: 200 })).toEqual({ id: 'channels', side: 'left' });
    expect(findDropTarget(boxes, { x: 100, y: 600 })).toEqual({ id: 'channels', side: 'bottom' });
    expect(findDropTarget(boxes, { x: 500, y: 10 })).toEqual({ id: 'main', side: 'top' });
    expect(findDropTarget(boxes, { x: 1200, y: 10 })).toEqual({ id: 'main', side: 'right' });
    expect(findDropTarget([], { x: 0, y: 0 })).toBeNull();
  });
});
