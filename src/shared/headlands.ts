import { CELL_H, CELL_W, cellCenter, X0 } from './grid';
import { seededRandom, type TerrainFamily } from './map-recipe';
import type { BlueprintRamp, HeightTier } from './terrain-blueprint';
import type { watershed } from './watershed';

// V5: two open divides running across the island, not enclosed hills. Each
// knot is [column, lowland edge, upland edge] in garden cells (south is +y).
// The upland can run out to sea well before the lower divide ends.
type Section = readonly [number, number, number];
const SECTIONS: Record<TerrainFamily, Section[]> = {
  inlet: [
    [-13, 17, -16],
    [-3, 22, -7],
    [7, 19, -6],
    [15, 11, 0],
    [23, 13, 2],
    [31, 10, 0],
    [38, 5, -2],
    [48, 12, 2],
    [57, -1, -6],
    [67, 1, -13],
  ],
  waterfall: [
    [-13, 20, -13],
    [1, 21, -2],
    [9, 16, 1],
    [16, 10, 2],
    [26, 13, 3],
    [37, 5, -3],
    [43, 6, -2],
    [49, 4, -3],
    [58, -1, -13],
    [67, 3, -16],
  ],
  wetlands: [
    [-13, 3, -8],
    [7, 5, -4],
    [14, 13, -1],
    [20, 12, 1],
    [26, 9, 0],
    [31, 12, -1],
    [38, 5, -4],
    [44, 10, -1],
    [49, 12, -1],
    [56, 0, -7],
    [67, 1, -16],
  ],
  peninsula: [
    [-13, 3, -10],
    [6, 5, -1],
    [13, 11, 3],
    [17, 12, 4],
    [24, 11, 3],
    [29, 13, 1],
    [38, 5, -4],
    [44, 9, -7],
    [57, 0, -15],
    [67, 5, -18],
  ],
};

type Land = { surface: string; tier: HeightTier };
type Neighbors = (id: number) => readonly number[];
export function raiseHeadlands(
  seed: string,
  family: TerrainFamily,
  land: ReadonlyMap<number, Land>,
  neighbors: Neighbors,
  basin?: ReturnType<typeof watershed>,
): ReadonlyMap<number, HeightTier> {
  const random = seededRandom(seed, 'headlands-v5');
  const phases = Array.from({ length: 4 }, () => random() * Math.PI * 2);
  const sections = SECTIONS[family];
  const edges = new Map<number, [number, number]>();
  function divide(x: number): [number, number] {
    const cached = edges.get(x);
    if (cached) return cached;
    const i = sections.findIndex(([col]) => col > x);
    const start = sections[i - 1]!,
      end = sections[i]!;
    const t = (x - start[0]) / (end[0] - start[0]);
    const sweep = (k: 1 | 2) =>
      Math.round(
        start[k] +
          (end[k] - start[k]) * t * t * (3 - 2 * t) +
          1.4 * Math.sin(x * 0.38 + phases[k]!) +
          0.75 * Math.sin(x * 0.81 + phases[k + 1]!),
      );
    // Let the escarpment recede behind the six house sites, not through
    // them. The forest and its pond, by contrast, *are* on the high ground.
    const west = family === 'inlet' || family === 'waterfall';
    let front = Math.min(13, sweep(1));
    if (x <= 9) {
      if (west) front = Math.min(22, Math.max(x <= 0 ? 21 : 14, sweep(1)));
      else front = Math.min(5, Math.max(x >= 5 && family === 'peninsula' ? 4 : 0, front));
    } else if (x >= 54 && x <= 61) front = Math.min(front, 0);
    else if (x >= 35 && x <= 40) front = Math.min(front, 5);
    // Keep the inlet's river mouth and both bridge approaches at sea level.
    else if (x >= 46 && x <= 52) front = Math.min(front, 11);
    const forest = x >= 31 && x <= 42;
    // Leave a broad meadow behind the forest, east of the ponds or
    // west of the river. Keep some wind in the contours of both banks.
    const east = family === 'inlet' || family === 'wetlands';
    const meadow = east ? x >= 43 && x <= 51 : x >= 5 && x <= 14;
    const back = forest ? Math.max(-1, sweep(2)) : meadow ? Math.max(-2, sweep(2)) : sweep(2);
    const ridge = Math.min(back, front - 6);
    const pair: [number, number] = [front, ridge];
    edges.set(x, pair);
    return pair;
  }
  // Continue each divide beneath the water. Clipping its smooth curve at
  // the rendered shore avoids a false low ledge curling around the end.
  const submerged = new Map<number, HeightTier>();
  for (const [id, tile] of land) {
    const p = cellCenter(id);
    const x = Math.floor((p.x - X0) / CELL_W),
      y = Math.floor(p.y / CELL_H);
    // Hold each waterfall across the entire channel, not one fall per meander.
    const fall = !basin && family === 'waterfall' && x >= 43 && x <= 53;
    const [front, ridge] = fall ? [5, -3] : divide(x);
    const hillside = y < ridge ? 2 : y < front ? 1 : 0;
    const grade = basin ? basin.grade(x, y, hillside) : hillside;
    if (tile.surface !== 'ground') submerged.set(id, grade);
    if (tile.surface === 'sea' || tile.surface === 'bridge') continue;
    // Closed ponds are level. Only the lake at the lookout is on high ground.
    if (tile.surface === 'pond') tile.tier = y < 2 && x >= 15 && x <= 31 ? 2 : 0;
    else tile.tier = grade;
  }
  // A cove, lake or river can clip off the tip of a divide. Keep only
  // districts large enough to build a neighborhood, never offshore knobs.
  for (const tier of basin ? ([0, 2, 1] as const) : ([2, 1] as const)) {
    const rest = new Set<number>();
    for (const [id, t] of land) if (t.surface === 'ground' && t.tier === tier) rest.add(id);
    for (const id of rest) {
      const region = [id];
      rest.delete(id);
      for (let i = 0; i < region.length; i++) for (const n of neighbors(region[i]!)) if (rest.delete(n)) region.push(n);
      if (region.length >= 72) continue;
      // Fill detached slivers of beach at the foot of a bluff instead
      // of requiring an extra stair on the waterline to reach them.
      if (tier === 0) {
        for (const n of region) land.get(n)!.tier = 1;
        continue;
      }
      const joinsTop =
        tier === 1 &&
        region.some((id) => neighbors(id).some((n) => land.get(n)?.surface === 'ground' && land.get(n)?.tier === 2));
      if (
        basin &&
        joinsTop &&
        !region.some((id) => neighbors(id).some((n) => land.get(n)?.surface === 'ground' && land.get(n)?.tier === 0))
      ) {
        for (const n of region) land.get(n)!.tier = 2;
      }
      if (!joinsTop) for (const n of region) land.get(n)!.tier = tier === 2 ? 1 : 0;
    }
  }
  return submerged;
}

// Give long fronts several spaced approaches. Prefer a straight landing
// with room to walk on and off it; leave the rest for residents to build on.
export function crossings(choices: BlueprintRamp[], paths: ReadonlySet<number>, spaceRoutes = false): BlueprintRamp[] {
  const selected: BlueprintRamp[] = [];
  for (const site of choices) {
    if (!paths.has(site.upper) || !paths.has(site.lower)) continue;
    // Several provisional paths may cross the same bend in a hillside.
    // In v6 they can share one stair; the final routes use the actual links.
    const p = cellCenter(site.upper);
    if (
      spaceRoutes &&
      selected.some(({ upper }) => {
        const q = cellCenter(upper);
        return Math.hypot(q.x - p.x, q.y - p.y) < CELL_W * 6;
      })
    )
      continue;
    selected.push(site);
  }
  const south = choices.filter(({ upper, lower }) => cellCenter(lower).y > cellCenter(upper).y);
  // Start in the interior, not on the first dry cell on a beach.
  const candidates = (south.length ? south : choices).sort(
    (a, b) => Math.abs(cellCenter(a.upper).x) - Math.abs(cellCenter(b.upper).x),
  );
  for (const ramp of candidates) {
    const p = cellCenter(ramp.upper);
    if (
      Math.abs(p.x) > 1540 ||
      p.y < -410 ||
      selected.some(({ upper }) => Math.abs(cellCenter(upper).x - p.x) < CELL_W * 13)
    )
      continue;
    selected.push(ramp);
  }
  if (!selected.length && candidates.length) selected.push(candidates[0]!);
  return selected;
}
