import { expect, test } from 'bun:test';
import { plan } from '../../src/client/world';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { emptyGround } from '../../src/shared/gardening';
import { CELL_H, CELL_W, cellAt, cellCenter } from '../../src/shared/grid';
import { loadLayout } from '../../src/shared/layout';
import { mapRecipeSchema, upgradeMap } from '../../src/shared/map-recipe';
import { createTerrainBlueprint } from '../../src/shared/terrain-blueprint';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { HOME_SPOTS } from '../../src/shared/village';

function around(id: number, dx: number, dy: number) {
  const { x, y } = cellCenter(id);
  return cellAt({ x: x + dx * CELL_W, y: y + dy * CELL_H });
}

function flood(start: number, allow: (id: number) => boolean) {
  const seen = new Set([start]);
  for (const id of seen) {
    for (const n of [around(id, -1, 0), around(id, 1, 0), around(id, 0, -1), around(id, 0, 1)])
      if (!seen.has(n) && allow(n)) seen.add(n);
  }
  return seen;
}

test('saved v5 islands keep their exact tiles, crossings, routes and bridges', () => {
  const checksums = ['982bc9d9', '05d0adbb', 'f6e79d39', 'f462320d'];
  for (const [i, { recipe }] of TERRAIN_PRESETS.entries()) {
    const saved = { ...recipe, version: 5 as const };
    expect(upgradeMap(mapRecipeSchema.parse(saved))).toEqual(saved);
    const old = loadLayout(saved);
    expect(old.terrain.elevation!.blueprint.checksum).toBe(checksums[i]!);
    expect(old.walking.onBridge(920, 500)).toBe(true);
    expect(loadLayout(recipe, old)).not.toBe(old);
  }
});

for (const { recipe } of TERRAIN_PRESETS) {
  test(`${recipe.family}: one channel reaches sea level; only a divided island needs a deck`, () => {
    const channels = new Set<string>();
    for (let i = 0; i < 16; i++) {
      const seed = i ? (i * 104729 + 1).toString(16).padStart(32, '0') : recipe.seed;
      const b = createTerrainBlueprint(seed, recipe.family, 6);
      const dry = flood(b.anchors.plaza!, (id) => b.tileAt(id)?.surface === 'ground');
      expect(b.hasBridge).toBe(!dry.has(b.anchors.farm!));
      expect(b.hasBridge).toBe(recipe.family === 'inlet');
      const channel = (id: number) => {
        const t = b.tileAt(id);
        return t?.surface === 'river' || t?.surface === 'bridge';
      };
      const stream = b.cellIds.filter(channel);
      channels.add(stream.join(','));
      expect(flood(stream[0]!, channel).size).toBe(stream.length);
      expect(stream.some((id) => b.tileAt(id)?.surface === 'bridge')).toBe(b.hasBridge);
      const outlet = stream.filter((id) => b.tileAt(around(id, 0, 1))?.surface === 'sea');
      expect(outlet.length).toBeGreaterThan(0);
      for (const id of outlet) expect(b.tileAt(id)).toMatchObject({ surface: 'river', waterTier: 0 });
      for (const { lower, upper } of b.ramps)
        for (const id of [lower, upper])
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++) expect(b.tileAt(around(id, dx, dy))?.surface).toBe('ground');
      for (const [key, path] of Object.entries(b.starterRoutes)) {
        expect(path.at(-1)).toBe(b.anchors[key]!);
        expect(path.every((id, i) => !i || b.canWalkEdge(path[i - 1]!, id))).toBe(true);
      }
      if (recipe.family !== 'waterfall') {
        expect(b.waterfalls).toHaveLength(0);
        continue;
      }
      const north = Math.min(...stream.map((id) => cellCenter(id).y));
      for (const id of stream.filter((id) => cellCenter(id).y === north)) {
        expect(b.tileAt(id)).toMatchObject({ surface: 'river', waterTier: 2 });
        for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy < 0; dy++) expect(b.heightAt(around(id, dx, dy))).toBe(2);
      }
      expect(b.waterfalls).toHaveLength(6);
      for (const { upper, lower } of b.waterfalls) {
        expect(lower).toBe(around(upper, 0, 1));
        expect(b.gradeAt(upper) - b.gradeAt(lower)).toBe(1);
      }
    }
    expect(channels.size).toBeGreaterThan(8);
  });

  test(`${recipe.family}: shore cliffs, deck, feet and routes agree with the rendered banks`, () => {
    const { terrain, walking, garden } = loadLayout(recipe);
    const elevation = terrain.elevation!;
    const b = elevation.blueprint;
    const ground = emptyGround();
    const move = createElevationMovement(
      elevation,
      ground,
      (x, y) => walking.footing(x, y) && !garden.blockedByObject(ground, x, y),
    );
    expect(elevation.seaCliffs.some(({ drop }) => drop === 2)).toBe(true);
    for (const { inside, outside, drop } of elevation.seaCliffs) {
      const p = cellCenter(inside);
      expect(b.heightAt(inside)).toBe(drop);
      expect(outside < 0 || b.tileAt(outside)?.surface === 'sea').toBe(true);
      expect(terrain.grid!.beach.contains(p.x, p.y)).toBe(false);
    }
    expect(walking.onBridge(920, 500)).toBe(b.hasBridge);
    if (recipe.family === 'waterfall') {
      expect([770, 240, -184].map((y) => elevation.heightAt(120, y))).toEqual([0, 1, 2]);
      // The old bridge location is water, not an invisible shortcut.
      const [left, right] = walking.riverBounds(500);
      const x = (left + right) / 2;
      expect(elevation.heightAt(x, 500)).toBeNull();
      expect(walking.waterAt(x, 500)).toBe('river');
      expect(move.walkSegment({ x: left - 40, y: 500 }, { x: right + 40, y: 500 })).toBe(false);
    }
    if (recipe.family === 'peninsula') {
      // The former deck reserve is available for building where it is dry.
      expect(garden.editableCell(cellAt({ x: 924, y: 486 }))).toBe(true);
    }
    if (b.hasBridge) {
      const [bank] = walking.riverBounds(604);
      expect(walking.footing(bank - 28.1, 604)).toBe(true);
      expect(walking.footing(bank - 27.9, 604)).toBe(false);
    }
    const start = walking.arrival(HOME_SPOTS[0]!, move.walkable);
    const places = ['north', 'plaza', 'shop', 'south'].map((key) => terrain.places[key]!);
    for (const place of [...places, ...HOME_SPOTS.slice(1)]) {
      const goal = walking.arrival(place, move.walkable);
      const path = plan(start, goal, move.walkable, move.walkSegment);
      expect(path.at(-1)).toEqual(goal);
      expect(path.every((p, i) => move.walkSegment(path[i - 1] ?? start, p))).toBe(true);
    }
  });
}
