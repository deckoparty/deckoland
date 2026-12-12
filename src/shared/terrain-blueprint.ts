// All versions share village coordinates and cell IDs. Never regrade a saved island.
import { CELL_H, CELL_W, COLS, cellAt, cellCenter, NORTH_ROWS, SOUTH_ROWS, WEST_COLS, X0 } from './grid';
import { crossings, raiseHeadlands } from './headlands';
import { HARBOR } from './island';
import type { Point } from './map';
import { seededRandom, TERRAIN_FAMILIES, type TerrainFamily } from './map-recipe';

export { TERRAIN_FAMILIES, type TerrainFamily } from './map-recipe';

import { HOME_SPOTS, villageMap } from './village';
import { watershed } from './watershed';

export type HeightTier = 0 | 1 | 2;
type Water = 'sea' | 'river' | 'pond';

export type BlueprintTile =
  | { readonly surface: 'ground'; readonly tier: HeightTier; readonly shore: boolean; readonly marsh: boolean }
  | { readonly surface: 'bridge'; readonly tier: 0; readonly below: Exclude<Water, 'sea'> }
  | { readonly surface: Water; readonly waterTier: HeightTier };

export interface BlueprintRamp {
  readonly lower: number;
  readonly upper: number;
}
export interface BlueprintFall {
  readonly upper: number;
  readonly lower: number;
}

type Draft = { surface: 'ground' | 'bridge' | Water; tier: HeightTier; below?: Exclude<Water, 'sea'> };
type XY = readonly [number, number];
type Oval = readonly [x: number, y: number, rx: number, ry: number];
const DIRS: readonly XY[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const RECIPE_SEED = /^[0-9a-f]{32}$/;
const WALK = new Set(['ground', 'bridge']);

const cell = (x: number, y: number): number => cellAt({ x: X0 + (x + 0.5) * CELL_W, y: (y + 0.5) * CELL_H });
const coords = ({ x, y }: Point): XY => [Math.floor((x - X0) / CELL_W), Math.floor(y / CELL_H)];
const distance = (x: number, y: number, [cx, cy, rx, ry]: Oval): number => Math.hypot((x - cx) / rx, (y - cy) / ry);
function adjacent(id: number): readonly number[] {
  if (!Number.isInteger(id) || id < 0) return [];
  const [x, y] = coords(cellCenter(id));
  if (cell(x, y) !== id) return [];
  return DIRS.map(([dx, dy]) => cell(x + dx, y + dy)).filter((id) => id >= 0);
}

export interface TerrainBlueprint {
  readonly version: 4 | 5 | 6;
  readonly hasBridge: boolean;
  readonly seed: string;
  readonly family: TerrainFamily;
  // Stable across insertion order/browser engines. Diagnostic only, not a security hash.
  readonly checksum: string;
  readonly cellIds: readonly number[];
  readonly anchors: Readonly<Record<string, number>>;
  readonly starterRoutes: Readonly<Record<string, readonly number[]>>;
  readonly ramps: readonly BlueprintRamp[];
  readonly waterfalls: readonly BlueprintFall[];
  tileAt(cellId: number): BlueprintTile | undefined;
  heightAt(cellId: number): HeightTier | null;
  /** For contour interpolation only. Never makes a submerged cell walkable. */
  gradeAt(cellId: number): HeightTier;
  canWalkEdge(fromCellId: number, toCellId: number): boolean;
}

type Plan = {
  shore: readonly Oval[];
  cuts: readonly Oval[];
  ponds: readonly Oval[];
  high: readonly Oval[];
};
const PLANS: Record<TerrainFamily, Plan> = {
  // A deep sea-facing mouth hooks into the northwest; sheltered coves along the rim.
  inlet: {
    shore: [
      [23, 11, 38, 24],
      [52, 15, 16, 23],
      [32, 28, 22, 12],
      [30, -7, 16, 6],
      [-4, 20, 9, 12],
    ],
    cuts: [
      [-10, -8, 20, 10],
      [3, -5, 14, 7],
      [12, -3, 8, 5],
      [65, 30, 7, 6],
    ],
    ponds: [
      [25, -6, 4, 3],
      [16, 28, 5, 3],
    ],
    high: [
      [6, 15, 9, 6],
      [56, 22, 9, 8],
      [31, -4, 7, 6],
    ],
  },
  // Full river across a broad two-step spine. The northern source cascades down.
  waterfall: {
    shore: [
      [25, 11, 38, 25],
      [53, 13, 16, 26],
      [38, 29, 22, 10],
      [42, -9, 18, 5],
      [-4, 19, 9, 13],
    ],
    cuts: [
      [-3, 37, 9, 6],
      [65, -8, 8, 6],
    ],
    ponds: [[22, -5, 5, 4]],
    high: [
      [40, -5, 10, 8],
      [55, -5, 8, 8],
      [23, 21, 10, 7],
    ],
  },
  // Several closed ponds, sodden lowlands and a short outlet at the bridge.
  wetlands: {
    shore: [
      [21, 12, 36, 25],
      [52, 14, 18, 24],
      [29, 30, 20, 10],
      [36, -8, 13, 6],
      [-5, 22, 9, 10],
    ],
    cuts: [
      [-8, -6, 10, 6],
      [62, 36, 10, 6],
    ],
    ponds: [
      [22, -6, 5, 3],
      [8, 1, 5, 3],
      [23, 8, 5, 4],
      [17, 25, 5, 4],
      [34, 24, 4, 3],
      [59, 29, 6, 4],
    ],
    high: [
      [11, 14, 7, 5],
      [29, -3, 7, 5],
      [58, 1, 8, 6],
    ],
  },
  // Long low southern tongue between two open bays, broad quiet northern side.
  peninsula: {
    shore: [
      [26, 7, 38, 18],
      [52, 13, 17, 25],
      [35, 29, 9, 12],
      [26, -8, 15, 6],
      [-3, 18, 10, 15],
    ],
    cuts: [
      [12, 34, 15, 11],
      [61, 36, 14, 7],
      [64, -9, 9, 7],
    ],
    ponds: [
      [23, -5, 4, 3],
      [30, 19, 5, 3],
    ],
    high: [
      [11, 0, 9, 6],
      [55, 0, 8, 7],
      [36, 29, 6, 8],
    ],
  },
};

function walkable(tile: Draft | undefined): boolean {
  return !!tile && WALK.has(tile.surface);
}
function tree(root: number, adjacentWalk: (id: number) => readonly number[]): Map<number, number> {
  const parent = new Map([[root, root]]);
  const queue = [root];
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]!;
    for (const next of adjacentWalk(here)) {
      if (parent.has(next)) continue;
      parent.set(next, here);
      queue.push(next);
    }
  }
  return parent;
}
function trace(parent: ReadonlyMap<number, number>, to: number): number[] {
  const route: number[] = [];
  for (let id = to; parent.has(id); id = parent.get(id)!) {
    route.push(id);
    if (parent.get(id) === id) return route.reverse();
  }
  return [];
}

function anchorIds(): Record<string, number> {
  const names = ['plaza', 'shop', 'farm', 'trail', 'pond', 'north', 'west', 'south'] as const;
  return Object.fromEntries([
    ...names.map((name) => [name, cellAt(villageMap.places[name]!)]),
    ...HOME_SPOTS.map((spot, index) => [`home-${index}`, cellAt(spot)]),
    ['harbor', cellAt(HARBOR)],
    ['bridge-west', cell(46, 14)],
    ['bridge-east', cell(52, 14)],
  ]);
}

export function createTerrainBlueprint(
  seed: string,
  selected?: TerrainFamily,
  version: TerrainBlueprint['version'] = 4,
): TerrainBlueprint {
  if (!RECIPE_SEED.test(seed)) throw new Error('Expected a 32-character lower-case island seed.');
  const family =
    selected ?? TERRAIN_FAMILIES[Math.floor(seededRandom(seed, 'terrain-v4-family')() * TERRAIN_FAMILIES.length)]!;
  const plan = PLANS[family];
  if (!plan) throw new Error('Unknown terrain blueprint family.');
  const rng = seededRandom(seed, `terrain-v4:${family}`);
  const jitter = () => Math.floor(rng() * 5) - 2;
  const [dx, dy, tx, ty, wiggle] = Array.from({ length: 5 }, jitter) as [number, number, number, number, number];
  const move = ([x, y, rx, ry]: Oval, h: number, v: number): Oval => [x + h, y + v, rx, ry];
  const ponds = plan.ponds.map((oval) => move(oval, dx, dy));
  const high = plan.high.map((oval) => move(oval, tx, ty));
  const basin = version === 6 ? watershed(seed, family) : undefined;
  const anchors = anchorIds();
  if (basin && family !== 'inlet') {
    delete anchors['bridge-west'];
    delete anchors['bridge-east'];
  }
  const protectedGround = new Set(
    Object.values(anchors).flatMap((id) => {
      const [x, y] = coords(cellCenter(id));
      return [id, ...DIRS.map(([a, b]) => cell(x + a, y + b))];
    }),
  );
  // A cross around a door can leave a coastal house reachable only
  // through its own walls. Leave room to walk around the footprint.
  if (basin)
    for (const door of HOME_SPOTS) {
      const [x, y] = coords(door);
      for (let dx = -3; dx <= 3; dx++)
        for (let dy = -3; dy <= 3; dy++) if (dx * dx + dy * dy <= 10) protectedGround.add(cell(x + dx, y + dy));
    }
  // The pond lookout is on a short dry access spur, not a protected
  // cross isolated in the middle of a seed-shifted pond.
  const [lookoutX, lookoutY] = coords(cellCenter(anchors.pond!));
  for (let south = 0; south <= 7; south++) {
    protectedGround.add(cell(lookoutX, lookoutY + south));
    protectedGround.add(cell(lookoutX - 1, lookoutY + south));
  }
  // Tie the ferry landing to the west-side beach without moving the boat.
  const [dockX, dockY] = coords(HARBOR);
  const [beachX, beachY] = coords(villageMap.places.west!);
  for (let x = dockX; x <= beachX; x++) {
    for (let y = Math.min(dockY, beachY); y <= Math.max(dockY, beachY); y++) {
      protectedGround.add(cell(x, y));
    }
  }
  // Widen the wooded side of the headland without closing the inlets.
  const cape: Oval = family === 'inlet' || family === 'wetlands' ? [47, -5, 12, 6] : [10, -6, 11, 6];
  const shore = version >= 5 ? [...plan.shore, cape] : plan.shore;
  const drafts = new Map<number, Draft>();
  for (let y = -NORTH_ROWS; y < SOUTH_ROWS; y++) {
    for (let x = -WEST_COLS; x < COLS; x++) {
      const id = cell(x, y);
      const northCoast = -12 + Math.round(1.35 * Math.sin(x * 0.28 + wiggle) + 0.55 * Math.cos(x * 0.56 + tx));
      const island =
        basin?.headland(x, y) ||
        ((version === 4 || y >= northCoast) &&
          shore.some((oval) => distance(x, y, move(oval, dx * 0.43, dy * 0.5)) < 1) &&
          !plan.cuts.some((oval) => distance(x, y, move(oval, dx * 0.5, dy * 0.5)) < 1));
      let land: Draft = { surface: island ? 'ground' : 'sea', tier: 0 };
      if (island && basin) {
        if (basin.channel(x, y)) land.surface = 'river';
        else if (ponds.some((oval) => distance(x, y, oval) < 1)) land.surface = 'pond';
      } else if (island) {
        const nearBridge = y >= 11 && y <= 17;
        // Ease into the bridge abutments. A one-row shift of several columns
        // used to split narrow rivers into a chain of disconnected pools.
        const meander = Math.sin(y / 5 + wiggle / 2);
        const amplitude =
          version === 5 ? Math.min(3, Math.max(0, Math.abs(y - 14) - 3) * 0.55) : family === 'waterfall' ? 3 : 5;
        const center = 49 + (nearBridge ? 0 : Math.round(meander * amplitude));
        const river =
          family === 'waterfall'
            ? y >= -12
            : family === 'peninsula'
              ? y >= 13
              : family === 'wetlands'
                ? y >= 13 && y <= 29
                : y >= 12 && y <= 21;
        const channel =
          river && Math.abs(x - center) <= (version === 5 || nearBridge || family === 'waterfall' ? 1 : 0);
        const inPond = ponds.some((oval) => distance(x, y, oval) < 1);
        if (channel) land = { surface: 'river', tier: family === 'waterfall' && y < 2 ? (y < -4 ? 2 : 1) : 0 };
        else if (inPond) land = { surface: 'pond', tier: 0 };
      }
      if (protectedGround.has(id)) land = { surface: 'ground', tier: 0 };
      if (!basin && land.surface === 'river' && x >= 47 && x <= 51 && y >= 13 && y <= 14) {
        land = { surface: 'bridge', tier: 0, below: 'river' };
      }
      drafts.set(id, land);
    }
  }
  if (basin) {
    // A meander can clip a second tip of land after reaching open water.
    // Only the continuous channel belongs to the river. Keep pond banks intact.
    const stream = tree(cell(basin.midstream.x, basin.midstream.y), (id) =>
      adjacent(id).filter((n) => drafts.get(n)?.surface === 'river'),
    );
    const bank = (id: number) => {
      const near = adjacent(id);
      return (
        near.length < 4 ||
        near.some((n) => {
          const surface = drafts.get(n)?.surface;
          return surface === 'sea' || surface === 'river';
        })
      );
    };
    for (const [id, tile] of drafts) {
      if (tile.surface === 'river' && !stream.has(id)) tile.surface = 'sea';
      if (tile.surface === 'pond' && (bank(id) || adjacent(id).some(bank))) tile.surface = 'ground';
    }
  }
  const flood = () => tree(anchors.plaza!, (id) => adjacent(id).filter((next) => walkable(drafts.get(next))));
  let dryNodes = flood();
  // A short walk around either end of a stream beats a bridge. Only span
  // the channel if the village really occupies two separate land masses.
  const hasBridge = !basin || !dryNodes.has(anchors.farm!);
  if (basin && hasBridge) {
    for (let y = 13; y <= 14; y++)
      for (let x = 47; x <= 51; x++) {
        const id = cell(x, y);
        if (drafts.get(id)?.surface === 'river') drafts.set(id, { surface: 'bridge', tier: 0, below: 'river' });
      }
    dryNodes = flood();
  }
  const paths = (parents: ReadonlyMap<number, number>) =>
    Object.fromEntries(Object.entries(anchors).map(([name, id]) => [name, trace(parents, id)]));
  let routes = paths(dryNodes);
  const disconnected = Object.entries(routes)
    .filter(([, route]) => !route.length)
    .map(([name]) => name);
  if (disconnected.length)
    throw new Error(`Disconnected starter anchor in ${family}:${seed}: ${disconnected.join(', ')}`);
  const starter = new Set(Object.values(routes).flat());
  // The clear belt can host fences/scenery later without consuming the only route.
  const belt = (cells: Set<number>) => new Set([...cells].flatMap((id) => [id, ...adjacent(id)]));
  let reserved = belt(starter);
  function nearRaisedRiver(id: number, minimum: HeightTier, radius: 1 | 2): boolean {
    if (family !== 'waterfall') return false;
    const near = adjacent(id);
    const checked = radius === 1 ? near : [...near, ...near.flatMap((n) => adjacent(n))];
    return checked.some((n) => {
      const tile = drafts.get(n);
      return tile?.surface === 'river' && tile.tier >= minimum;
    });
  }

  for (const [id, tile] of drafts) {
    if (tile.surface !== 'ground') continue;
    if (!dryNodes.has(id)) {
      drafts.set(id, { surface: 'sea', tier: 0 });
      continue;
    }
    const [x, y] = coords(cellCenter(id));
    if (
      version === 4 &&
      !reserved.has(id) &&
      (high.some((oval) => distance(x, y, oval) < 1) || nearRaisedRiver(id, 1, 2))
    )
      tile.tier = 1;
  }
  let submerged: ReadonlyMap<number, HeightTier> | undefined;
  if (version >= 5) submerged = raiseHeadlands(seed, family, drafts, adjacent, basin);
  else {
    const plateau = [...drafts].filter(([id, tile]) => {
      if (tile.surface !== 'ground' || tile.tier !== 1) return false;
      const [x, y] = coords(cellCenter(id));
      return (
        (high.some((oval) => distance(x, y, oval) < 0.66) || nearRaisedRiver(id, 2, 1)) &&
        adjacent(id).length === 4 &&
        adjacent(id).every((n) => {
          const tile = drafts.get(n);
          return (tile?.surface === 'ground' && tile.tier === 1) || (tile?.surface === 'river' && tile.tier === 2);
        })
      );
    });
    for (const [, tile] of plateau) tile.tier = 2;
  }

  // A stair needs shoulders, not just two dry endpoints. Check diagonals
  // too, including edges at the limit of the addressable grid.
  function inland(id: number) {
    const [x, y] = coords(cellCenter(id));
    for (let a = x - 1; a <= x + 1; a++)
      for (let b = y - 1; b <= y + 1; b++) {
        const land = drafts.get(cell(a, b));
        if (land?.surface !== 'ground') return false;
      }
    return true;
  }
  const ramps: BlueprintRamp[] = [];
  const rampKeys = new Set<string>();
  const edgeKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
  for (const tier of [1, 2]) {
    const seen = new Set<number>();
    for (const [id, draft] of drafts) {
      if (draft.surface !== 'ground' || draft.tier !== tier || seen.has(id)) continue;
      const peers = tree(id, (here) =>
        adjacent(here).filter((n) => drafts.get(n)?.surface === 'ground' && drafts.get(n)?.tier === tier),
      );
      const choices: BlueprintRamp[] = [];
      for (const upper of peers.keys()) {
        seen.add(upper);
        for (const lower of adjacent(upper)) {
          const land = drafts.get(lower);
          if (land?.surface === 'ground' && land.tier === tier - 1) choices.push({ lower, upper });
        }
      }
      if (version >= 5) {
        const sites = basin ? choices.filter(({ upper, lower }) => inland(upper) && inland(lower)) : choices;
        for (const ramp of crossings(sites, starter, !!basin)) {
          ramps.push(Object.freeze(ramp));
          rampKeys.add(edgeKey(ramp.lower, ramp.upper));
        }
      } else if (choices.length) {
        const first = choices[Math.floor(rng() * choices.length)]!;
        const [x, y] = coords(cellCenter(first.upper));
        const other = choices.find(({ upper }) => {
          const [a, b] = coords(cellCenter(upper));
          return Math.abs(x - a) + Math.abs(y - b) >= 9;
        });
        for (const ramp of other ? [first, other] : [first]) {
          ramps.push(Object.freeze(ramp));
          rampKeys.add(edgeKey(ramp.lower, ramp.upper));
        }
      }
    }
  }

  // An isolated shelf can surround a lower shelf; check the whole graph rather
  // than assuming that one downhill ramp per component reaches the plaza.
  for (;;) {
    const reached = tree(anchors.plaza!, (id) => {
      const here = drafts.get(id)!;
      return adjacent(id).filter((n) => {
        const next = drafts.get(n)!;
        return walkable(next) && (here.tier === next.tier || rampKeys.has(edgeKey(id, n)));
      });
    });
    const inaccessible = [...drafts].find(([id, tile]) => walkable(tile) && !reached.has(id));
    if (!inaccessible) {
      if (basin) {
        routes = paths(reached);
        reserved = belt(new Set(Object.values(routes).flat()));
      }
      break;
    }
    let connection: BlueprintRamp | undefined;
    for (const [from, here] of drafts) {
      if (!reached.has(from) || here.surface !== 'ground') continue;
      for (const to of adjacent(from)) {
        const next = drafts.get(to)!;
        if (reached.has(to) || next.surface !== 'ground' || Math.abs(here.tier - next.tier) !== 1) continue;
        if (basin && (!inland(from) || !inland(to))) continue;
        connection = here.tier < next.tier ? { lower: from, upper: to } : { lower: to, upper: from };
        break;
      }
      if (connection) break;
    }
    if (!connection) throw new Error(`Terrace has no one-tier approach in ${family}:${seed}`);
    ramps.push(Object.freeze(connection));
    rampKeys.add(edgeKey(connection.lower, connection.upper));
  }

  const tiles = new Map<number, BlueprintTile>();
  const waterfalls: BlueprintFall[] = [];
  for (const [id, draft] of drafts) {
    if (draft.surface === 'ground') {
      const neighbors = adjacent(id);
      tiles.set(
        id,
        Object.freeze({
          surface: draft.surface,
          tier: draft.tier,
          shore: draft.tier === 0 && neighbors.some((n) => drafts.get(n)?.surface === 'sea'),
          marsh:
            family === 'wetlands' &&
            draft.tier === 0 &&
            !reserved.has(id) &&
            neighbors.some((n) => drafts.get(n)?.surface === 'pond'),
        }),
      );
    } else if (draft.surface === 'bridge') {
      tiles.set(id, Object.freeze({ surface: 'bridge', tier: 0, below: draft.below! }));
    } else {
      tiles.set(id, Object.freeze({ surface: draft.surface, waterTier: draft.tier }));
      if (draft.surface === 'river' && draft.tier > 0) {
        for (const lower of adjacent(id)) {
          const downstream = drafts.get(lower);
          if (downstream?.surface === 'river' && downstream.tier === draft.tier - 1)
            waterfalls.push(Object.freeze({ upper: id, lower }));
        }
      }
    }
  }
  const heightAt = (id: number) => {
    const tile = tiles.get(id);
    return tile?.surface === 'ground' || tile?.surface === 'bridge' ? tile.tier : null;
  };
  const canWalkEdge = (from: number, to: number) => {
    const a = heightAt(from);
    const b = heightAt(to);
    return a !== null && b !== null && adjacent(from).includes(to) && (a === b || rampKeys.has(edgeKey(from, to)));
  };
  const ids = [...tiles.keys()].sort((a, b) => a - b);
  // Canonical field order and sorted edge/cell ordinals; no locale-sensitive sorting.
  const canonical = JSON.stringify([
    family,
    ids.map((id) => [id, tiles.get(id)]),
    ramps.map(({ lower, upper }) => [lower, upper]),
    waterfalls.map(({ upper, lower }) => [upper, lower]),
    routes,
  ]);
  let checksum = 2166136261;
  for (let i = 0; i < canonical.length; i++) checksum = Math.imul(checksum ^ canonical.charCodeAt(i), 16777619);
  return Object.freeze({
    version,
    hasBridge,
    seed,
    family,
    checksum: (checksum >>> 0).toString(16).padStart(8, '0'),
    anchors: Object.freeze(anchors),
    starterRoutes: Object.freeze(
      Object.fromEntries(Object.entries(routes).map(([key, route]) => [key, Object.freeze(route)])),
    ),
    cellIds: Object.freeze(ids),
    ramps: Object.freeze(ramps),
    waterfalls: Object.freeze(waterfalls),
    tileAt: (id: number) => tiles.get(id),
    heightAt,
    gradeAt: (id: number) => heightAt(id) ?? submerged?.get(id) ?? 0,
    canWalkEdge,
  });
}
