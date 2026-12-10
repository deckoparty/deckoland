import type { Point } from './map';

// One fixed logical grid. Original garden IDs are a durable public contract.
export const CELL_W = 44;
export const CELL_H = 36;
export const COLS = 67;
export const SOUTH_ROWS = 41;
export const NORTH_ROWS = 14;
// Existing nonnegative cell IDs still refer to exactly the same world coordinates.
const NORTH_ID_ROW = 64;
export const X0 = -1254;
export const WEST_COLS = 13;
const WEST_X = X0 - WEST_COLS * CELL_W;
const WEST_ID = 6000;
export function cellAt({ x, y }: Point): number {
  const col = Math.floor((x - X0) / CELL_W);
  const row = Math.floor(y / CELL_H);
  if (col < -WEST_COLS || col >= COLS || row < -NORTH_ROWS || row >= SOUTH_ROWS) return -1;
  if (col < 0) return WEST_ID + (row + NORTH_ROWS) * WEST_COLS + WEST_COLS + col;
  return (row < 0 ? NORTH_ID_ROW - row - 1 : row) * COLS + col;
}

export function cellCenter(index: number): Point {
  if (index >= WEST_ID) {
    const offset = index - WEST_ID;
    return {
      x: WEST_X + ((offset % WEST_COLS) + 0.5) * CELL_W,
      y: (Math.floor(offset / WEST_COLS) - NORTH_ROWS + 0.5) * CELL_H,
    };
  }
  const encoded = Math.floor(index / COLS);
  const row = encoded >= NORTH_ID_ROW ? NORTH_ID_ROW - encoded - 1 : encoded;
  return { x: X0 + ((index % COLS) + 0.5) * CELL_W, y: (row + 0.5) * CELL_H };
}
