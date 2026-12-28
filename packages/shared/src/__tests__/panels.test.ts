import { describe, expect, it } from 'vitest';
import { computePanelBounds, PANEL_IDS, panelIdFromWindowName, panelWindowName } from '../panels';

const area = { x: 0, y: 0, width: 1920, height: 1040 };

describe('panel windows', () => {
  it('recognises only its own window names', () => {
    for (const id of PANEL_IDS) expect(panelIdFromWindowName(panelWindowName(id))).toBe(id);
    for (const name of ['', 'chat', 'echo-panel-', 'echo-panel-other', '_blank']) {
      expect(panelIdFromWindowName(name)).toBeNull();
    }
  });

  it('starts at its own side of the screen', () => {
    expect(computePanelBounds('chat', null, area)).toEqual({
      x: 1476,
      y: 240,
      width: 420,
      height: 560,
    });
    expect(computePanelBounds('servers', null, area).x).toBe(24);
  });

  it('keeps a saved place that fits', () => {
    const saved = { x: 100, y: 80, width: 500, height: 700 };
    expect(computePanelBounds('chat', saved, area)).toEqual(saved);
  });

  it('brings back a window left on a removed screen', () => {
    const saved = { x: 2600, y: -900, width: 500, height: 700 };
    expect(computePanelBounds('chat', saved, area)).toEqual({ ...saved, x: 1420, y: 0 });
  });

  it('limits the size to the screen and the minimum', () => {
    const huge = { x: 0, y: 0, width: 5000, height: 5000 };
    expect(computePanelBounds('voice', huge, area)).toEqual(area);
    const tiny = { x: 10, y: 10, width: 1, height: 1 };
    expect(computePanelBounds('chat', tiny, area)).toMatchObject({ width: 360, height: 360 });
  });
});
