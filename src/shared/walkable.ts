// Shared geometry: free landscaping is checked against the same scenery and water as walking.
import { houseFootprint, onIsland, POND } from './island';
import { inRect } from './map';
import { sceneryBlocked } from './scenery';
import { type Point, villageMap } from './village';

const EDGE = { left: 23, top: 23, right: 23, bottom: 24 };
const BLOCK_PAD = { left: 8, right: 8, top: 5, bottom: 6 };
const RIVER_PAD = { left: 5, right: 6 };
const OUT_OF_RIVER: [number, number] = [785, 977];
const { x: X_MIN, y: Y_MIN, h: HEIGHT } = villageMap.bounds;
const homeFootprints = villageMap.homes.map((h) => houseFootprint(h.door));
const allSlots = villageMap.homes.map((h) => h.slot);
const shopFootprint = villageMap.blocks[3]!;
const { width: WIDTH, river: RIVER } = villageMap;
// Reach the full padded east bank at the bridge's landing, rather than leave a narrow water gap.
export const BRIDGE_LANDING = { ...villageMap.bridge, w: villageMap.bridge.w + 8 };

/** Left and right water edge at a given height, interpolated between the polygon's vertices. */
export function riverBounds(y: number): [number, number] {
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < RIVER.length; i++) {
    const a = RIVER[i]!;
    const b = RIVER[(i + 1) % RIVER.length]!;
    if (!((a.y <= y && y < b.y) || (b.y <= y && y < a.y))) continue;
    const [low, high] = a.y < b.y ? [a, b] : [b, a];
    const x = low.x + (high.x - low.x) * ((y - low.y) / (high.y - low.y));
    if (x < left) left = x;
    if (x > right) right = x;
  }
  return Number.isFinite(left) ? [left, right] : OUT_OF_RIVER;
}

export function isWater(x: number, y: number): boolean {
  if (!onIsland(x, y) || Math.hypot((x - POND.x) / POND.rx, (y - POND.y) / POND.ry) < 1) return true;
  const [left, right] = riverBounds(y);
  return x > left - RIVER_PAD.left && x < right + RIVER_PAD.right && !inRect(BRIDGE_LANDING, x, y);
}

function insideFootprint(r: { x: number; y: number; w: number; h: number }, x: number, y: number): boolean {
  return (
    x > r.x - BLOCK_PAD.left &&
    x < r.x + r.w + BLOCK_PAD.right &&
    y > r.y - BLOCK_PAD.top &&
    y < r.y + r.h + BLOCK_PAD.bottom
  );
}

export function houseBlocked(x: number, y: number, slots: readonly number[]): boolean {
  return slots.some((slot) => {
    const footprint = homeFootprints[slot];
    return footprint && insideFootprint(footprint, x, y);
  });
}

/** With no slot list, also exclude future lots (used when reserving garden cells). */
export function clear(x: number, y: number, slots: readonly number[] = allSlots): boolean {
  if (
    x < X_MIN + EDGE.left ||
    y < Y_MIN + EDGE.top ||
    x > WIDTH - EDGE.right ||
    y > Y_MIN + HEIGHT - EDGE.bottom ||
    isWater(x, y)
  )
    return false;
  const blocked = houseBlocked(x, y, slots) || insideFootprint(shopFootprint, x, y);
  const rooted = villageMap.roots.some((c) => Math.hypot(x - c.x, y - c.y) < c.r);
  return !blocked && !rooted && !sceneryBlocked(x, y);
}

/** A painted door is an interaction anchor, not necessarily a safe place to stand. */
export function arrival(spot: Point, walkable = clear): Point {
  if (walkable(spot.x, spot.y)) return { ...spot };
  for (let r = 1; r <= 80; r++) {
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ] as const) {
      const p = { x: spot.x + dx * r, y: spot.y + dy * r };
      if (walkable(p.x, p.y)) return p;
    }
  }
  return { ...spot };
}
