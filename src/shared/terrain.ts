import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';
import { createGridTerrain, type GridShape, type GridTerrain } from './grid-terrain';
import { BASE_SHORE, extendWest, HARBOR, onIsland, POND, SHORE } from './island';
import type { Circle, Place, Point } from './map';
import { type MapRecipe, seededRandom } from './map-recipe';
import { type Shrub, scenery } from './scenery';
import { createElevatedTerrain, type TerrainElevation } from './terrain-v4';
import { createVariedIsland } from './varied-island';
import { villageMap } from './village';

type TreeRoot = Circle & { kind?: 'palm' };

export interface Terrain {
  grid?: GridTerrain;
  elevation?: TerrainElevation;
  shore: readonly Point[];
  gardenShore: readonly Point[];
  pond: Point & { rx: number; ry: number };
  river: readonly Point[];
  roots: readonly TreeRoot[];
  shrubs: readonly Shrub[];
  places: Readonly<Record<string, Place>>;
}

export const legacyTerrain: Terrain = {
  shore: SHORE,
  gardenShore: BASE_SHORE,
  pond: POND,
  river: villageMap.river,
  roots: villageMap.roots,
  shrubs: scenery,
  places: villageMap.places,
};

/** Left and right water edge at a given height, interpolated between the polygon's vertices. */
export function riverEdges(river: readonly Point[], y: number): [number, number] {
  let left = Infinity;
  let right = -Infinity;
  for (let i = 0; i < river.length; i++) {
    const a = river[i]!;
    const b = river[(i + 1) % river.length]!;
    if (!((a.y <= y && y < b.y) || (b.y <= y && y < a.y))) continue;
    const x = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return Number.isFinite(left) ? [left, right] : [785, 977];
}

/** An existing island gets the A finish without re-cutting the island or its banks. */
export function withAIslandFinish(old: Terrain): Terrain {
  const bank = (y: number) => riverEdges(old.river, y);
  const surfacing = createGridTerrain(old.shore, old.gardenShore, old.pond, bank);
  const shape = (ring: readonly Point[]): GridShape => ({
    rings: [ring],
    contains: (x, y) => onIsland(x, y, ring),
  });
  // The original walking guard has a 5px/6px margin around the visible river.
  const lake = old.pond;
  const ellipse = Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return { x: lake.x + lake.rx * Math.cos(a), y: lake.y + lake.ry * Math.sin(a) };
  });
  const grid: GridTerrain = {
    land: shape(old.shore),
    garden: shape(old.gardenShore),
    river: shape(old.river),
    pond: { rings: [ellipse], contains: (x, y) => Math.hypot((x - lake.x) / lake.rx, (y - lake.y) / lake.ry) < 1 },
    beach: {
      rings: surfacing.beach.rings,
      contains: (x, y) => onIsland(x, y, old.shore) && surfacing.beach.contains(x, y),
    },
  };
  return {
    ...old,
    grid,
    roots: old.roots.map((root) => (grid.beach.contains(root.x, root.y) ? { ...root, kind: 'palm' } : root)),
  };
}

/** V1 varies the island around a reserved village core. Keep this recipe stable for saved cell IDs. */
export function createTerrain(recipe: MapRecipe): Terrain {
  if (recipe.version === 4 || recipe.version === 5 || recipe.version === 6) return createElevatedTerrain(recipe);
  if (recipe.version === 3) return createVariedIsland(recipe.seed);
  const rng = seededRandom(recipe.seed, 'terrain-v1');
  const between = (min: number, max: number) => Math.round(min + rng() * (max - min));
  const baseShore = BASE_SHORE.map(({ x, y }) => ({
    x: Math.max(-1229, Math.min(1650, x + between(-70, 70))),
    y: Math.max(-478, Math.min(1426, y + between(-75, 75))),
  }));
  const shifts = new Map<number, { center: number; width: number }>();
  for (const { y } of villageMap.river) {
    // Both banks use the same offset at each height; the bridge and its approaches do not move.
    if (!shifts.has(y) && (y < 336 || y > 627)) shifts.set(y, { center: between(-85, 85), width: between(-20, 24) });
  }
  const river = villageMap.river.map(({ x, y }, i) => {
    const shift = shifts.get(y);
    return { x: shift ? x + shift.center + (i < villageMap.river.length / 2 ? -shift.width : shift.width) : x, y };
  });
  const pond = { x: between(-535, -260), y: between(-268, -224), rx: between(96, 145), ry: between(49, 70) };
  const places = {
    ...villageMap.places,
    north: { x: between(155, 605), y: between(-320, -245), label: '북쪽 숲' },
    pond: { x: pond.x, y: pond.y + pond.ry + 25, label: '숲 연못' },
    south: { x: between(220, 565), y: between(1080, 1205), label: '남쪽 해안' },
  };
  const keepClear = [...Object.values(places), ...villageMap.homes.flatMap(({ door, decor }) => [door, decor])];
  const spaced = (p: Point, others: readonly Point[], gap: number) =>
    others.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= gap);
  const dry = (x: number, y: number) => {
    if (!onIsland(x, y, baseShore) || Math.hypot((x - pond.x) / pond.rx, (y - pond.y) / pond.ry) < 1) return false;
    const [left, right] = riverEdges(river, y);
    return x <= left - 6 || x >= right + 6;
  };
  const roots = villageMap.roots.filter(({ x, y }) => x > -950 && x < 1500 && y >= 0 && y <= 920 && dry(x, y));
  const shrubs = scenery.filter(({ x, y }) => dry(x, y));
  for (const [x0, x1, y0, y1, count] of [
    [-750, -120, -363, -95, 6], // Pond-side grove
    [25, 715, -378, -108, 7], // Northern woods
    [-1020, -300, 930, 1240, 5], // Orchard edge
    [-220, 630, 995, 1275, 5], // Southern coast
    [1120, 1470, 1020, 1190, 3], // Far bank
  ] as const) {
    for (let placed = 0, tries = 0; placed < count && tries < count * 24; tries++) {
      const p = { x: between(x0, x1), y: between(y0, y1) };
      if (
        !spaced(p, keepClear, 90) ||
        !spaced(p, roots, 94) ||
        !spaced(p, shrubs, 95) ||
        ![-42, 0, 42].every((dx) => [-36, 0, 36].every((dy) => dry(p.x + dx, p.y + dy)))
      )
        continue;
      if (placed++ % 3 === 2) shrubs.push({ ...p, name: `grove-shrub-${shrubs.length}`, rx: between(30, 43), ry: 16 });
      else roots.push({ ...p, r: between(22, 30) });
    }
  }
  const shore = extendWest(baseShore);
  if (recipe.version === 1) return { shore, gardenShore: baseShore, pond, river, roots, shrubs, places };
  const grid = createGridTerrain(shore, baseShore, pond, (y) => riverEdges(river, y));
  const dryCell = ({ x, y }: Point) =>
    grid.land.contains(x, y) && !grid.river.contains(x, y) && !grid.pond.contains(x, y);
  const beachRoots: TreeRoot[] = roots
    .filter(dryCell)
    .map((root) => (grid.beach.contains(root.x, root.y) ? { ...root, kind: 'palm' } : root));
  // Earlier preview saves get the art swap only, not new blocked or reserved cells.
  if (recipe.grove === 'coastal-palms') {
    for (const [x0, x1, y0, y1] of [
      [36, 320, 1160, 1360],
      [625, 801, 1180, 1360],
      [1090, 1350, 1190, 1360],
      [-1750, -1500, 675, 817],
      [-1750, -1500, 942, 1045],
    ] as const) {
      const options: Point[] = [];
      for (let y = y0; y < y1; y += CELL_H) {
        for (let x = x0; x < x1; x += CELL_W) {
          const id = cellAt({ x, y });
          if (id < 0) continue;
          const p = cellCenter(id);
          if (
            grid.beach.contains(p.x, p.y) &&
            spaced(p, beachRoots, 89) &&
            spaced(p, shrubs, 57) &&
            spaced(p, [...keepClear, HARBOR], 76) &&
            [-16, 0, 16].every((dx) => [-15, 0, 15].every((dy) => dryCell({ x: p.x + dx, y: p.y + dy })))
          )
            options.push(p);
        }
      }
      const spot = options[Math.floor(rng() * options.length)];
      if (spot) beachRoots.push({ ...spot, r: 15, kind: 'palm' });
    }
  }
  return {
    grid,
    shore: grid.land.rings[0]!,
    gardenShore: grid.garden.rings[0]!,
    river: grid.river.rings[0]!,
    pond,
    roots: beachRoots,
    shrubs: shrubs.filter(dryCell),
    places,
  };
}
