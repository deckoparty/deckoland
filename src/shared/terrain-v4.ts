import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';
import { type GridArc, type GridShape, type GridTerrain, gridShape, nearContours } from './grid-terrain';
import { HARBOR } from './island';
import { inRect } from './map';
import { type MapRecipe, seededRandom } from './map-recipe';
import { scenery } from './scenery';
import type { Terrain } from './terrain';
import { createTerrainBlueprint, type HeightTier, type TerrainBlueprint } from './terrain-blueprint';
import { BRIDGE_LANDING, villageMap } from './village';

type ElevatedIsland = Extract<MapRecipe, { version: 4 | 5 | 6 }>;
const CARDINAL = [
  [-CELL_W, 0],
  [0, -CELL_H],
  [CELL_W, 0],
  [0, CELL_H],
] as const;

export interface TerrainElevation {
  readonly blueprint: TerrainBlueprint;
  readonly bridge?: GridShape;
  readonly cliffs?: readonly GridArc[];
  readonly seaCliffs: readonly (GridArc & { drop: 1 | 2 })[];
  readonly nearCliff?: (x: number, y: number) => boolean;
  readonly shelves: Readonly<Record<1 | 2, GridShape>>;
  /** Same cell ID coordinates used by the garden, points may lie across a rounded cap. */
  cellAt: typeof cellAt;
  cellCenter: typeof cellCenter;
  /** Null on actual rounded water. Active traversal is integrated separately. */
  heightAt(x: number, y: number): HeightTier | null;
  starterReserved(x: number, y: number): boolean;
}

// Surface colour only: neither the shore cells nor the tiers in a saved recipe move.
function beachCells(blueprint: TerrainBlueprint) {
  const sand = new Set<number>();
  for (const id of blueprint.cellIds) {
    const tile = blueprint.tileAt(id);
    if (tile?.surface !== 'ground' || tile.tier !== 0) continue;
    const { x, y } = cellCenter(id);
    if (Math.hypot(x - HARBOR.x, y - HARBOR.y) < 88) sand.add(id);
    // Some coasts end at the grid limit, with no sea cell on the far side.
    if (!tile.shore && !CARDINAL.some(([dx, dy]) => cellAt({ x: x + dx, y: y + dy }) < 0)) continue;
    // Sweep overlapping fans inland. Wide bays at the ferry and south beach
    // taper into narrower headlands instead of tracing the coast at a fixed offset.
    const west = Math.max(0, 1 - Math.hypot(x - HARBOR.x, y - HARBOR.y) / 510);
    const south = Math.max(0, 1 - Math.hypot(x - 420, y - 1400) / 990);
    const depth = 2.1 + 0.8 * Math.sin(x / 155 + y / 129) + 3.8 * Math.max(west, south);
    const reach = Math.floor(depth);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        if (dx * dx + dy * dy > depth * depth) continue;
        const next = cellAt({ x: x + dx * CELL_W, y: y + dy * CELL_H });
        const target = blueprint.tileAt(next);
        if (target?.surface === 'ground' && target.tier === 0) sand.add(next);
      }
  }
  return sand;
}

function groundCover(blueprint: TerrainBlueprint) {
  const sand = beachCells(blueprint);
  const beach = gridShape((x, y) => sand.has(cellAt({ x, y })), { smooth: true });
  const phase = seededRandom(blueprint.seed, 'dry-meadows')() * Math.PI * 2;
  const open = new Set<number>();
  const { x: left, y: top, w, h } = BRIDGE_LANDING;
  for (const id of blueprint.cellIds) {
    if (blueprint.tileAt(id)?.surface !== 'ground' || sand.has(id)) continue;
    const { x, y } = cellCenter(id);
    if (
      blueprint.hasBridge &&
      x >= left - CELL_W &&
      x <= left + w + CELL_W &&
      y >= top - CELL_H &&
      y <= top + h + CELL_H
    )
      continue;
    if (
      CARDINAL.some(([dx, dy]) => {
        const next = cellAt({ x: x + dx, y: y + dy });
        return sand.has(next) || next < 0 || blueprint.tileAt(next)?.surface === 'sea';
      })
    )
      continue;
    // Vary the broad patches and their finer edges independently of the layout seed stream.
    const u = x + 54 * Math.sin(y / 105 + phase) + 25 * Math.cos(x / 91 - y / 126);
    const v = y + 22 * Math.sin(x / 64 - phase);
    const field =
      Math.cos(u / 213 + v / 99) +
      Math.sin(v / 81 - u / 308 + phase) +
      0.68 * Math.sin(u / 98 + v / 119) +
      0.47 * Math.cos(v / 173 - u / 130 + phase);
    if (field > 1.68) open.add(id);
  }
  // Keep only patches at least two cells across in both directions.
  const clearing = new Set<number>();
  for (const id of open) {
    const { x, y } = cellCenter(id);
    const square = [
      id,
      cellAt({ x: x + CELL_W, y }),
      cellAt({ x, y: y + CELL_H }),
      cellAt({ x: x + CELL_W, y: y + CELL_H }),
    ];
    if (square.every((cell) => open.has(cell))) for (const cell of square) clearing.add(cell);
  }
  const clearings = gridShape((x, y) => clearing.has(cellAt({ x, y })), { smooth: true });
  return { beach, clearings };
}

/** Reconstruct v4's original masks or v5's shared rendering and traversal curves. */
export function createElevatedTerrain(recipe: ElevatedIsland): Terrain {
  const blueprint = createTerrainBlueprint(recipe.seed, recipe.family, recipe.version);
  const tile = (x: number, y: number) => blueprint.tileAt(cellAt({ x, y }));
  const ground = (x: number, y: number) => tile(x, y)?.surface === 'ground';
  // Exactly the visible deck, with square entry corners: rounding a separate
  // water cutout here creates spuriously submerged pockets inside the decking.
  const { x, y, w, h } = BRIDGE_LANDING;
  const bridge: GridShape | undefined = blueprint.hasBridge
    ? {
        rings: [
          [
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
          ],
        ],
        contains: (x, y) => inRect(BRIDGE_LANDING, x, y),
      }
    : undefined;
  const starterCells = new Set(Object.values(blueprint.starterRoutes).flat());
  for (const { upper, lower } of blueprint.ramps) {
    starterCells.add(upper);
    starterCells.add(lower);
  }
  // Reserve exact route and ramp cells for paths; existing islands keep their old editing contract.
  const starterReserved = (x: number, y: number) => starterCells.has(cellAt({ x, y }));
  const smooth = recipe.version >= 5;
  const shape = (sample: (x: number, y: number) => boolean) => gridShape(sample, { smooth });
  const seaCliffs: (GridArc & { drop: 1 | 2 })[] = [];
  const grid: GridTerrain = {
    land: gridShape(
      (x, y) => {
        const here = tile(x, y);
        return !!here && here.surface !== 'sea';
      },
      {
        smooth,
        arc(span) {
          // The submerged grade continues the inland divides past the water.
          // Use the real shoreline instead to meet the sea at a single level.
          const inside = blueprint.tileAt(span.inside);
          if (inside?.surface === 'ground' && inside.tier) seaCliffs.push({ ...span, drop: inside.tier });
        },
      },
    ),
    river: shape((x, y) => {
      const here = tile(x, y);
      return here?.surface === 'river' || (here?.surface === 'bridge' && here.below === 'river');
    }),
    pond: shape((x, y) => tile(x, y)?.surface === 'pond'),
    ...groundCover(blueprint),
    garden: gridShape((x, y) => ground(x, y) && !starterReserved(x, y)),
  };
  const cliffs: GridArc[] | undefined = smooth ? [] : undefined;
  const shelf = (tier: 1 | 2) =>
    gridShape((x, y) => blueprint.gradeAt(cellAt({ x, y })) >= tier, {
      smooth,
      arc(span) {
        if (span.outside >= 0) cliffs?.push(span);
      },
    });
  const shelves = { 1: shelf(1), 2: shelf(2) };
  const heightAt = (x: number, y: number): HeightTier | null => {
    if (!grid.land.contains(x, y) || grid.pond.contains(x, y)) return null;
    if (grid.river.contains(x, y)) return bridge?.contains(x, y) ? 0 : null;
    if (shelves[2].contains(x, y)) return 2;
    return shelves[1].contains(x, y) ? 1 : 0;
  };
  // Keep an actual walking shoulder around the routes, house doors, ferry and village services.
  const important = [
    ...[...starterCells].map(cellCenter),
    ...Object.values(villageMap.places),
    ...villageMap.homes.flatMap(({ door, decor }) => [door, decor]),
    HARBOR,
  ];
  const clearScenery = (x: number, y: number, width: number) =>
    heightAt(x, y) !== null && important.every((p) => Math.hypot(x - p.x, y - p.y) >= width + 36);
  const roots = villageMap.roots
    .filter(({ x, y, r }) => clearScenery(x, y, r))
    .map((root) => (grid.beach.contains(root.x, root.y) ? { ...root, kind: 'palm' as const } : root));
  const shrubs = scenery.filter(({ x, y, rx }) => clearScenery(x, y, rx));
  const water = blueprint.cellIds.find((id) => blueprint.tileAt(id)?.surface === 'pond');
  const pond = water !== undefined ? cellCenter(water) : villageMap.places.pond!;
  return {
    grid,
    elevation: {
      blueprint,
      bridge,
      cliffs,
      seaCliffs,
      shelves,
      cellAt,
      cellCenter,
      heightAt,
      starterReserved,
      nearCliff:
        cliffs &&
        nearContours(
          cliffs.map((arc) => arc.points),
          28,
        ),
    },
    roots,
    shrubs,
    places: villageMap.places,
    shore: grid.land.rings[0]!,
    gardenShore: grid.garden.rings[0]!,
    river: grid.river.rings[0]!,
    pond: { ...pond, rx: CELL_W / 2, ry: CELL_H / 2 },
  };
}
