// Shared geometry: free landscaping is checked against the same scenery and water as walking.
import { CLIMB_FOOTPRINT } from './climb';
import { HUT_FOOTPRINT } from './hut';
import { houseFootprint, onIsland } from './island';
import { inRect } from './map';
import { brushesShrub, sceneryBlocked } from './scenery';
import { legacyTerrain, riverEdges, type Terrain } from './terrain';
import { type Point, villageMap } from './village';

const EDGE = { left: 23, top: 23, right: 23, bottom: 24 };
const BLOCK_PAD = { left: 8, right: 8, top: 5, bottom: 6 };
const RIVER_PAD = { left: 5, right: 6 };
const { x: X_MIN, y: Y_MIN, h: HEIGHT } = villageMap.bounds;
const homeFootprints = villageMap.homes.map((h) => houseFootprint(h.door));
const allSlots = villageMap.homes.map((h) => h.slot);
const shopFootprint = villageMap.blocks[3]!;
const { width: WIDTH } = villageMap;
// Widen around the existing centerline, inside the protected bridge site. Existing
// paths, garden cells and terrain recipes keep their coordinates. The east lip
// still reaches the full padded riverbank on the older layouts.
const SHOULDER = 23;
export const BRIDGE_LANDING = {
  ...villageMap.bridge,
  y: villageMap.bridge.y - SHOULDER,
  w: villageMap.bridge.w + 8,
  h: villageMap.bridge.h + SHOULDER * 2,
};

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

export type Walkable = ReturnType<typeof createWalkable>;
export function createWalkable({ shore, gardenShore, river, pond, roots, shrubs, grid }: Terrain) {
  const riverBounds = (y: number) => riverEdges(river, y);

  function waterAt(x: number, y: number): 'sea' | 'pond' | 'river' | null {
    if (grid) {
      if (!grid.land.contains(x, y)) return 'sea';
      if (grid.pond.contains(x, y)) return 'pond';
      if (grid.river.contains(x, y) && !inRect(BRIDGE_LANDING, x, y)) return 'river';
      return null;
    }
    if (!onIsland(x, y, shore)) return 'sea';
    if (Math.hypot((x - pond.x) / pond.rx, (y - pond.y) / pond.ry) < 1) return 'pond';
    const [left, right] = riverBounds(y);
    return x > left - RIVER_PAD.left && x < right + RIVER_PAD.right && !inRect(BRIDGE_LANDING, x, y) ? 'river' : null;
  }

  const isWater = (x: number, y: number) => waterAt(x, y) !== null;

  /** With no slot list, also exclude future lots (used when reserving garden cells). */
  function clear(x: number, y: number, slots: readonly number[] = allSlots): boolean {
    if (
      x < X_MIN + EDGE.left ||
      y < Y_MIN + EDGE.top ||
      x > WIDTH - EDGE.right ||
      y > Y_MIN + HEIGHT - EDGE.bottom ||
      isWater(x, y)
    )
      return false;
    const blocked =
      houseBlocked(x, y, slots) ||
      insideFootprint(shopFootprint, x, y) ||
      insideFootprint(HUT_FOOTPRINT, x, y) ||
      insideFootprint(CLIMB_FOOTPRINT, x, y);
    const rooted = roots.some((c) => Math.hypot(x - c.x, y - c.y) < c.r);
    return !blocked && !rooted && !sceneryBlocked(x, y, shrubs);
  }

  /** A painted door is an interaction anchor, not necessarily a safe place to stand. */
  function arrival(spot: Point, walkable = clear): Point {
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

  return {
    riverBounds,
    isWater,
    waterAt,
    clear,
    arrival,
    // Do not feed new western coastal cells into v1's existing vegetation/gardening recipe.
    gardenClear: (x: number, y: number) =>
      (grid ? grid.garden.contains(x, y) : onIsland(x, y, gardenShore)) && clear(x, y),
    brushesShrub: (x: number, y: number) => brushesShrub(x, y, shrubs),
  };
}

export const legacyWalkable = createWalkable(legacyTerrain);
export const { arrival, clear, isWater, riverBounds } = legacyWalkable;
