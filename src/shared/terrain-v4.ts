import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';
import { type GridArc, type GridShape, type GridTerrain, gridShape, nearContours } from './grid-terrain';
import { HARBOR } from './island';
import { inRect } from './map';
import type { MapRecipe } from './map-recipe';
import { scenery } from './scenery';
import type { Terrain } from './terrain';
import { createTerrainBlueprint, type HeightTier, type TerrainBlueprint } from './terrain-blueprint';
import { BRIDGE_LANDING, villageMap } from './village';

type ElevatedIsland = Extract<MapRecipe, { version: 4 | 5 }>;
const CARDINAL = [
  [-CELL_W, 0],
  [0, -CELL_H],
  [CELL_W, 0],
  [0, CELL_H],
] as const;

export interface TerrainElevation {
  readonly blueprint: TerrainBlueprint;
  readonly bridge: GridShape;
  readonly cliffs?: readonly GridArc[];
  readonly nearCliff?: (x: number, y: number) => boolean;
  readonly shelves: Readonly<Record<1 | 2, GridShape>>;
  /** Same cell ID coordinates used by the garden, points may lie across a rounded cap. */
  cellAt: typeof cellAt;
  cellCenter: typeof cellCenter;
  /** Null on actual rounded water. Active traversal is integrated separately. */
  heightAt(x: number, y: number): HeightTier | null;
  starterReserved(x: number, y: number): boolean;
}

/** Reconstruct v4's original masks or v5's shared rendering and traversal curves. */
export function createElevatedTerrain(recipe: ElevatedIsland): Terrain {
  const blueprint = createTerrainBlueprint(recipe.seed, recipe.family, recipe.version);
  const tile = (x: number, y: number) => blueprint.tileAt(cellAt({ x, y }));
  const ground = (x: number, y: number) => tile(x, y)?.surface === 'ground';
  // Exactly the visible deck, with square entry corners: rounding a separate
  // water cutout here creates spuriously submerged pockets inside the decking.
  const { x, y, w, h } = BRIDGE_LANDING;
  const bridge: GridShape = {
    rings: [
      [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
    ],
    contains: (x, y) => inRect(BRIDGE_LANDING, x, y),
  };
  const starterCells = new Set(Object.values(blueprint.starterRoutes).flat());
  for (const { upper, lower } of blueprint.ramps) {
    starterCells.add(upper);
    starterCells.add(lower);
  }
  // Reserve exact route and ramp cells for paths; existing islands keep their old editing contract.
  const starterReserved = (x: number, y: number) => starterCells.has(cellAt({ x, y }));
  const smooth = recipe.version === 5;
  const shape = (sample: (x: number, y: number) => boolean) => gridShape(sample, { smooth });
  const grid: GridTerrain = {
    land: shape((x, y) => {
      const here = tile(x, y);
      return !!here && here.surface !== 'sea';
    }),
    river: shape((x, y) => {
      const here = tile(x, y);
      return here?.surface === 'river' || (here?.surface === 'bridge' && here.below === 'river');
    }),
    pond: shape((x, y) => tile(x, y)?.surface === 'pond'),
    beach: shape((x, y) => {
      const here = tile(x, y);
      if (here?.surface !== 'ground' || here.tier !== 0) return false;
      if (here.shore || Math.hypot(x - HARBOR.x, y - HARBOR.y) < 88) return true;
      return CARDINAL.some(([dx, dy]) => {
        const next = tile(x + dx, y + dy);
        return next?.surface === 'ground' && next.shore && next.tier === 0;
      });
    }),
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
    if (grid.river.contains(x, y)) return bridge.contains(x, y) ? 0 : null;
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
