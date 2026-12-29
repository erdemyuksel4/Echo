export const STAGE_GAP = 12;
/** Below this the stage scrolls instead. */
const MIN_TILE_HEIGHT = 110;
const PICTURE_RATIO = 16 / 9;

export interface StageTile {
  width: number;
  height: number;
}

/**
 * The size that every tile gets so that together they fill the stage. Of all numbers of columns it
 * takes the one where a picture inside a tile becomes largest.
 */
export function stageTile(count: number, width: number, height: number): StageTile {
  let best: StageTile = { width: 0, height: 0 };
  let bestPicture = -1;
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const tile = {
      width: Math.floor((width - STAGE_GAP * (columns - 1)) / columns),
      height: Math.max(MIN_TILE_HEIGHT, Math.floor((height - STAGE_GAP * (rows - 1)) / rows)),
    };
    // Rows that do not fit count by what would be seen of them.
    const isTooTall = (tile.height + STAGE_GAP) * rows - STAGE_GAP > height;
    const picture = Math.min(tile.width, tile.height * PICTURE_RATIO) * (isTooTall ? 0.5 : 1);
    if (tile.width > 0 && picture > bestPicture) {
      best = tile;
      bestPicture = picture;
    }
  }
  return best;
}
