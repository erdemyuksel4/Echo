import { describe, expect, it } from 'vitest';
import { STAGE_GAP, stageTile } from '../src/renderer/src/services/stageGrid';

const columnsOf = (count: number, width: number, height: number): number =>
  Math.round((width + STAGE_GAP) / (stageTile(count, width, height).width + STAGE_GAP));

describe('voice stage', () => {
  it('gives one person all of it', () => {
    expect(stageTile(1, 860, 700)).toEqual({ width: 860, height: 700 });
  });

  it('puts people beside each other or below, whatever leaves them larger', () => {
    expect(columnsOf(2, 1600, 600)).toBe(2);
    expect(columnsOf(2, 600, 900)).toBe(1);
    expect(columnsOf(4, 1200, 700)).toBe(2);
    expect(columnsOf(9, 1200, 700)).toBe(3);
  });

  it('never needs more room than there is', () => {
    for (let count = 1; count <= 12; count++) {
      const { width, height } = stageTile(count, 1000, 700);
      const columns = Math.floor((1000 + STAGE_GAP) / (width + STAGE_GAP));
      const rows = Math.ceil(count / columns);
      expect(rows * (height + STAGE_GAP) - STAGE_GAP).toBeLessThanOrEqual(700);
    }
  });

  it('keeps tiles usable in a tiny window', () => {
    expect(stageTile(10, 300, 150).height).toBeGreaterThanOrEqual(110);
    expect(stageTile(3, 0, 0)).toEqual({ width: 0, height: 0 });
  });
});
