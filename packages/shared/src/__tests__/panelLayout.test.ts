import { describe, expect, it } from 'vitest';
import {
  columnWidth,
  DEFAULT_PANEL_LAYOUT as START,
  findDropTarget,
  moveSlot,
  parsePanelLayout,
  resizeSlot,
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
    expect(columnWidth(minimal, ['channels'])).toMatchObject({ width: 210, shrinks: false });
    const fill = resizeSlot(START, 'members', { mode: 'fill' });
    expect(columnWidth(fill, ['channels', 'members'])).toMatchObject({ grows: true, max: 440 });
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
