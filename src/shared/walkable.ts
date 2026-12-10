// Shared geometry: free landscaping is checked against the same scenery and water as walking.
import { houseFootprint, onIsland } from './island';
import { inRect } from './map';
import { brushesShrub, sceneryBlocked } from './scenery';
import { legacyTerrain, riverEdges, type Terrain } from './terrain';
import { type Point, villageMap } from './village';

const EDGE = { left: 23, top: 23, right: 23, bottom: 24 };
const BLOCK_PAD = { left: 8, right: 8, top: 5, bottom: 6 };
const RIVER_PAD = { left: 5, right: 6 };
const { x: X_MIN, y: Y_MIN, h: HEIGHT } = villageMap.bounds;
const blocks = [...villageMap.homes.map((h) => houseFootprint(h.door)), villageMap.blocks[3]!];
const { width: WIDTH } = villageMap;
// Reach the full padded east bank at the bridge's landing, rather than leave a narrow water gap.
export const BRIDGE_LANDING = { ...villageMap.bridge, w: villageMap.bridge.w + 8 };

export type Walkable = ReturnType<typeof createWalkable>;
export function createWalkable({ shore, river, pond, roots, shrubs }: Terrain) {
  const riverBounds = (y: number) => riverEdges(river, y);

  function isWater(x: number, y: number): boolean {
    if (!onIsland(x, y, shore) || Math.hypot((x - pond.x) / pond.rx, (y - pond.y) / pond.ry) < 1) return true;
    const [left, right] = riverBounds(y);
    return x > left - RIVER_PAD.left && x < right + RIVER_PAD.right && !inRect(BRIDGE_LANDING, x, y);
  }

  /** True when a foot position is on walkable ground. */
  function clear(x: number, y: number): boolean {
    if (
      x < X_MIN + EDGE.left ||
      y < Y_MIN + EDGE.top ||
      x > WIDTH - EDGE.right ||
      y > Y_MIN + HEIGHT - EDGE.bottom ||
      isWater(x, y)
    )
      return false;
    const blocked = blocks.some(
      (r) =>
        x > r.x - BLOCK_PAD.left &&
        x < r.x + r.w + BLOCK_PAD.right &&
        y > r.y - BLOCK_PAD.top &&
        y < r.y + r.h + BLOCK_PAD.bottom,
    );
    const rooted = roots.some((c) => Math.hypot(x - c.x, y - c.y) < c.r);
    return !blocked && !rooted && !sceneryBlocked(x, y, shrubs);
  }

  /** A painted door is an interaction anchor, not necessarily a safe place to stand. */
  function arrival(spot: Point): Point {
    if (clear(spot.x, spot.y)) return { ...spot };
    for (let r = 1; r <= 28; r++) {
      for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
      ] as const) {
        const p = { x: spot.x + dx * r, y: spot.y + dy * r };
        if (clear(p.x, p.y)) return p;
      }
    }
    return { ...spot };
  }

  return { riverBounds, isWater, clear, arrival, brushesShrub: (x: number, y: number) => brushesShrub(x, y, shrubs) };
}

export const legacyWalkable = createWalkable(legacyTerrain);
export const { arrival, clear, isWater, riverBounds } = legacyWalkable;
