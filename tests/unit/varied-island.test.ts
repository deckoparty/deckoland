import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { plan, visibleLine } from '../../src/client/world';
import { castLine, FISH } from '../../src/shared/fishing';
import { HARBOR } from '../../src/shared/island';
import { loadLayout } from '../../src/shared/layout';
import type { Point } from '../../src/shared/map';
import { CURRENT_ISLAND_VERSION, newMapRecipe, upgradeMap } from '../../src/shared/map-recipe';
import { villageMap } from '../../src/shared/village';
import { BRIDGE_LANDING, type Walkable } from '../../src/shared/walkable';

const seedAt = (i: number) => createHash('sha256').update(`seed-suite:${i}`).digest('hex').slice(0, 32);
const recipeAt = (i: number) => ({ version: 3, seed: seedAt(i) }) as const;

test('only new islands get v4; all finished and migrated recipes keep their identities', () => {
  expect(newMapRecipe(CURRENT_ISLAND_VERSION)).toMatchObject({ version: 4 });
  const v1 = newMapRecipe(1);
  const v2 = { version: 2, seed: seedAt(2), grove: 'coastal-palms' } as const;
  const v3 = recipeAt(0);
  expect(upgradeMap()).toMatchObject({ version: 2, source: 'legacy' });
  expect(upgradeMap(v1)).toMatchObject({ version: 2, seed: v1.seed, source: 'v1' });
  expect(upgradeMap(v2)).toBe(v2);
  expect(upgradeMap(v3)).toBe(v3);
});

test('coastline, channel and pond layout are deterministic but not palette swaps', () => {
  let optionalPool = false;
  let onlyOnePool = false;
  const southernCoasts = new Set<number>();
  const mouths: number[] = [];
  const shores = new Set<string>();
  const channels = new Set<string>();
  const ponds = new Set<string>();
  for (let i = 0; i < 24; i++) {
    const recipe = recipeAt(i);
    const first = loadLayout(recipe);
    const second = loadLayout(recipe);
    const { terrain, walking } = first;
    const grid = terrain.grid!;
    expect(grid.land.rings).toEqual(second.terrain.grid!.land.rings);
    expect(grid.river.rings).toEqual(second.terrain.grid!.river.rings);
    expect(grid.pond.rings).toEqual(second.terrain.grid!.pond.rings);
    expect(terrain.roots).toEqual(second.terrain.roots);
    expect([...first.garden.WILD_TREES]).toEqual([...second.garden.WILD_TREES]);
    expect(grid.land.rings).toHaveLength(1);
    expect(grid.river.rings).toHaveLength(1);
    expect(grid.pond.rings.length).toBeLessThanOrEqual(2);
    if (grid.pond.rings.length > 1) optionalPool = true;
    else onlyOnePool = true;
    const [left, right] = walking.riverBounds(1242);
    mouths.push((left + right) / 2);
    southernCoasts.add(terrain.places.south!.x);
    shores.add(JSON.stringify(grid.land.rings));
    channels.add(JSON.stringify(grid.river.rings));
    ponds.add(JSON.stringify(grid.pond.rings));
  }
  expect(shores.size).toBe(24);
  expect(channels.size).toBe(24);
  expect(ponds.size).toBe(24);
  expect(Math.max(...mouths) - Math.min(...mouths)).toBeGreaterThan(550);
  expect(Math.max(...southernCoasts) - Math.min(...southernCoasts)).toBeGreaterThan(800);
  expect(optionalPool && onlyOnePool).toBe(true);
});

/** Coarse flood with segment checks; empty islands and narrow bridge pinches
 * cannot pass merely because their named destination coordinates are dry. */
function connected(anchors: readonly Point[], walking: Walkable): void {
  const x0 = -1866;
  const y0 = -480;
  const step = 24;
  const cols = 146;
  const rows = 81;
  const from = (i: number) => ({ x: x0 + (i % cols) * step, y: y0 + Math.floor(i / cols) * step });
  function nearest(p: Point): number {
    const col = Math.round((p.x - x0) / step);
    const row = Math.round((p.y - y0) / step);
    const choices = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => (row + dy) * cols + col + dx));
    return choices.find((i) => visibleLine(p, from(i), walking.clear)) ?? -1;
  }
  const start = nearest(anchors[0]!);
  expect(start).toBeGreaterThan(-1);
  const visited = new Set([start]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i]!;
    const x = u % cols;
    const y = Math.floor(u / cols);
    for (const [dx, dy] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ] as const) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= cols || y + dy >= rows) continue;
      const v = (y + dy) * cols + (x + dx);
      if (visited.has(v) || !visibleLine(from(u), from(v), walking.clear)) continue;
      visited.add(v);
      queue.push(v);
    }
  }
  for (const p of anchors) {
    expect(walking.clear(p.x, p.y)).toBe(true);
    expect(visited.has(nearest(p))).toBe(true);
  }
}

test('64 seeds keep all households, landmark routes and fish habitats accessible', () => {
  const deck = BRIDGE_LANDING;
  const crossing = { x: deck.x + deck.w / 2, y: deck.y + deck.h / 2 };
  const houses = villageMap.homes.map(({ door }) => door);
  for (let i = 0; i < 64; i++) {
    const { terrain, walking, garden } = loadLayout(recipeAt(i));
    const { north, pond, south, west, farm, trail, plaza, shop } = terrain.places;
    connected([...houses, north!, pond!, south!, west!, farm!, trail!, plaza!, shop!, HARBOR], walking);
    expect(terrain.grid!.beach.contains(south!.x, south!.y)).toBe(true);
    expect(garden.WILD_TREES.size).toBe(10);
    expect(walking.waterAt(crossing.x, crossing.y)).toBe(null);
    expect(walking.waterAt(crossing.x, deck.y - 18)).toBe('river');
    expect(walking.waterAt(HARBOR.x - 100, HARBOR.y)).toBe('sea');
    // The main pond is asymmetrical: choose a point on the real water
    // contour, not on the ellipse used as one part of its generator.
    const spot = Array.from({ length: 21 }, (_, d) => ({ x: pond!.x, y: pond!.y - d * 4 })).find(
      ({ x, y }) => walking.waterAt(x, y) === 'pond',
    );
    const line = spot && castLine(pond!, spot, 1, walking);
    expect(line?.species && FISH[line.species].water).toBe('pond');
    for (const y of [deck.y + 16, deck.y + deck.h - 16]) {
      const a = { x: deck.x - 14, y };
      const b = { x: deck.x + deck.w + 14, y };
      expect(visibleLine(a, b, walking.clear)).toBe(true);
    }
    if (i === 0 || i === 1 || i === 4) {
      // The actual game pathfinder, not just the flood validator.
      expect(plan(HARBOR, shop!, walking.clear).at(-1)).toEqual(shop!);
      expect(plan(houses[2]!, pond!, walking.clear).at(-1)).toEqual(pond!);
    }
  }
}, 20_000);
