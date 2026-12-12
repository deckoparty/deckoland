import { expect, test } from 'bun:test';
import { makeTerraceArt } from '../../src/client/render/terrace-art';
import { plan } from '../../src/client/world';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { emptyGround } from '../../src/shared/gardening';
import { CELL_H, CELL_W, cellAt, cellCenter } from '../../src/shared/grid';
import { loadLayout } from '../../src/shared/layout';
import type { MapRecipe } from '../../src/shared/map-recipe';
import { outdoorConnectorTarget } from '../../src/shared/outdoor-catalog';
import { starterPocket } from '../../src/shared/pocket';
import { TERRAIN_PRESETS as presets } from '../../src/shared/terrain-presets';
import { BRIDGE_LANDING, HOME_SPOTS } from '../../src/shared/village';

// Replay the original recipes, even when the new-island picker advances.
const TERRAIN_PRESETS = presets.map(({ recipe }) => ({ recipe: { ...recipe, version: 5 as const } }));

function island(recipe: Extract<MapRecipe, { version: 5 | 6 }>) {
  const { terrain, walking, garden } = loadLayout(recipe);
  const elevation = terrain.elevation!;
  const ground = emptyGround();
  const clear = (x: number, y: number) => walking.clear(x, y) && !garden.blockedByObject(ground, x, y);
  const movement = () => createElevationMovement(elevation, ground, clear);
  return { terrain, walking, garden, elevation, ground, clear, movement, bp: elevation.blueprint };
}

test('inlet: a curved bank leaves room for take-off and the wide stair guides feet through its real opening', () => {
  const { movement, elevation } = island(TERRAIN_PRESETS[0]!.recipe);
  const move = movement();
  for (const x of [450, 484]) {
    const p = { x, y: 246 };
    while (p.y > 150 && move.jumpTarget(p, 0, -1) === undefined) {
      const next = { x, y: p.y - 1 };
      expect(move.manualStep(p, next)).toBe(true);
      p.y--;
    }
    const to = move.jumpTarget(p, 0, -1)!;
    expect(elevation.heightAt(x, p.y - 24)).toBe(0);
    const landing = move.jumpLanding(p, cellAt(p), to)!;
    expect(landing.x).toBe(x);
    expect(elevation.heightAt(x, landing.y)).toBe(1);
  }
  for (const x of [362, 430]) {
    let p = { x, y: 230 };
    while (p.y > 150) {
      const guide = move.stairGuide(p, 0, -1);
      if (!guide) expect(move.jumpTarget(p, 0, -1)).toBeUndefined();
      const next = { x: p.x + (guide?.x ?? 0), y: p.y + (guide?.y ?? -1) };
      expect(move.segment(p, next)).toBe(true);
      p = next;
    }
    expect(elevation.heightAt(p.x, p.y)).toBe(1);
  }
});

test('the river supports both feet and a click below a cliff finishes beyond the visible earth', () => {
  const { elevation, walking, ground } = island(TERRAIN_PRESETS[0]!.recipe);
  const move = createElevationMovement(elevation, ground, walking.footing);
  expect(walking.clear(857, 604)).toBe(true);
  expect(walking.isWater(859, 604)).toBe(true);
  expect(move.walkable(840, 604)).toBe(false);
  expect(move.walkable(829, 604)).toBe(true);
  expect(move.walkable(920, 554)).toBe(false);
  expect(move.walkable(920, 541)).toBe(true);
  expect(move.walkSegment({ x: 790, y: 486 }, { x: 1073, y: 486 })).toBe(true);

  const from = { x: 535, y: 240 };
  const dirt = { x: 535, y: 188 };
  expect(move.segment(from, dirt)).toBe(true);
  expect(move.walkSegment(from, dirt)).toBe(false);
  expect(move.manualStep({ x: 535, y: 207 }, { x: 535, y: 206 })).toBe(false);
  const route = plan(from, dirt, move.walkable, move.walkSegment);
  expect(route.at(-1)!.y).toBeGreaterThan(206);
  expect(route.every((p, i) => move.walkSegment(route[i - 1] ?? from, p))).toBe(true);

  const lip = { x: 535, y: 165 };
  const to = move.jumpTarget(lip, 0, 1)!;
  const landing = move.jumpLanding(lip, cellAt(lip), to)!;
  expect(cellAt(landing)).toBe(to);
  expect(landing.x).toBe(lip.x);
  expect(landing.y).toBeGreaterThan(206);
  expect(move.walkable(landing.x, landing.y)).toBe(true);
});

test('the chart colour samples cover three separate heights on the waterfall island', () => {
  const { elevation } = island(TERRAIN_PRESETS[1]!.recipe);
  expect([770, 240, -184].map((y) => elevation.heightAt(120, y))).toEqual([0, 1, 2]);
});

test('returning from the wetland beach does not raycast across the island to find the starting cell', () => {
  const { terrain, elevation, garden, ground, walking } = island(TERRAIN_PRESETS[2]!.recipe);
  const from = terrain.places.south!;
  const home = HOME_SPOTS[0]!;
  let samples = 0;
  const clear = (x: number, y: number) => {
    samples++;
    return walking.clear(x, y, [0]) && !garden.blockedByObject(ground, x, y);
  };
  const { segment } = createElevationMovement(elevation, ground, clear);
  const route = plan(from, home, clear, segment);
  expect(route.at(-1)).toEqual(home);
  // Count collision samples rather than wall-clock time. Row-major
  // start selection took nearly three million on this real trip home.
  expect(samples).toBeLessThan(50_000);
  expect(route.every((p, i) => segment(route[i - 1] ?? from, p))).toBe(true);
});

// Count only open, editable land. A strip wrapped around a small hill or
// split by the starter paths does not make a usable garden.
function hasGarden(ids: Set<number>) {
  for (const id of ids) {
    const start = cellCenter(id);
    let fits = true;
    for (let col = 0; col < 8 && fits; col++)
      for (let row = 0; row < 6; row++)
        if (!ids.has(cellAt({ x: start.x + col * CELL_W, y: start.y + row * CELL_H }))) {
          fits = false;
          break;
        }
    if (fits) return true;
  }
  return false;
}

for (const { recipe } of TERRAIN_PRESETS) {
  test(`${recipe.family}: sand widens at both beaches and bare patches stay off the bridge approaches`, () => {
    const { terrain, bp, walking } = island(recipe);
    const { beach, clearings } = terrain.grid!;
    const south = cellCenter(cellAt(terrain.places.south!));
    const west = cellCenter(cellAt(terrain.places.west!));
    for (let i = 1; i <= 4; i++) {
      expect(beach.contains(south.x, south.y + i * CELL_H)).toBe(true);
      expect(beach.contains(west.x - i * CELL_W, west.y)).toBe(true);
    }
    const { x, y, w, h } = BRIDGE_LANDING;
    for (const bank of [x - 12, x + w + 12]) {
      expect(clearings!.contains(bank, y + h / 2)).toBe(false);
      expect(beach.contains(bank, y + h / 2)).toBe(false);
    }

    let bare = 0;
    for (const id of bp.cellIds) {
      const p = cellCenter(id);
      const sand = beach.contains(p.x, p.y);
      const earth = clearings!.contains(p.x, p.y);
      if (!sand && !earth) continue;
      expect(walking.waterAt(p.x, p.y)).toBeNull();
      if (sand) expect(bp.heightAt(id)).toBe(0);
      if (earth) {
        expect(sand).toBe(false);
        bare++;
      }
    }
    expect(bare).toBeGreaterThan(0);
  });

  for (const version of [5, 6] as const)
    test(`v${version} ${recipe.family}: the woodland and pond sit on a broad upper meadow with room to build on both levels`, () => {
      // Include seeds where a bend of the coast, a ramp and starter trees
      // used to leave a one-cell pinch across the last open patch.
      for (const k of [0, 3, 6, 11, 22, 47, 51]) {
        const seed = k ? (k * 104729 + 1).toString(16).padStart(32, '0') : recipe.seed;
        const { elevation, bp, garden, clear, movement, walking, ground } = island({ ...recipe, seed, version });
        expect(bp.version).toBe(version);
        expect(bp.heightAt(bp.anchors.north!)).toBe(2);
        expect(bp.heightAt(bp.anchors.pond!)).toBe(2);
        expect(bp.waterfalls.length > 0).toBe(recipe.family === 'waterfall');
        const plots = [new Set<number>(), new Set<number>(), new Set<number>()];
        for (const id of bp.cellIds) {
          const { x, y } = cellCenter(id);
          const tier = bp.heightAt(id);
          expect(elevation.heightAt(x, y)).toBe(tier);
          if (tier && garden.editableCell(id) && clear(x, y)) plots[tier]!.add(id);
        }
        for (const tier of [1, 2]) expect(hasGarden(plots[tier]!), `tier ${tier} seed ${seed}`).toBe(true);
        for (const route of Object.values(bp.starterRoutes))
          expect(route.every((id, i) => !i || bp.canWalkEdge(route[i - 1]!, id))).toBe(true);
        const { segment } = movement();
        const { walkSegment } = createElevationMovement(elevation, ground, walking.footing);
        for (const { upper, lower } of bp.ramps) {
          expect(walkSegment(cellCenter(lower), cellCenter(upper))).toBe(true);
          expect(segment(cellCenter(upper), cellCenter(lower))).toBe(true);
          expect(segment(cellCenter(lower), cellCenter(upper))).toBe(true);
        }
      }
    });

  test(`${recipe.family}: rendered cliff arcs block walking on both sides, except at ramps and placed stairs`, () => {
    const { elevation, bp, movement, ground, garden, walking, clear, terrain } = island(recipe);
    const { segment } = movement();
    const from = walking.arrival(HOME_SPOTS[0]!, clear);
    for (const destination of [terrain.places.north!, terrain.places.pond!]) {
      const to = walking.arrival(destination, clear);
      const route = plan(from, to, clear, segment);
      expect(route.at(-1)).toEqual(to);
      expect(route.every((step, i) => segment(route[i - 1] ?? from, step))).toBe(true);
    }
    const { faces } = makeTerraceArt(bp.gradeAt, bp.canWalkEdge, elevation.cliffs);
    let built = false;
    for (const { cell, neighbor, points } of faces) {
      if (bp.heightAt(cell) === null || bp.heightAt(neighbor) === null) continue;
      const upper = cellCenter(cell),
        lower = cellCenter(neighbor);
      expect(segment(upper, lower)).toBe(false);
      expect(segment(lower, upper)).toBe(false);
      // Compare both sides of the painted curve at its midpoint, not
      // just cell centres. Its inward normal points to the higher land.
      const mid = Math.floor(points.length / 2);
      const a = points[mid - 1]!,
        b = points[mid]!;
      const x = (a.x + b.x) / 2,
        y = (a.y + b.y) / 2;
      const dx = (b.y - a.y) / 3,
        dy = (a.x - b.x) / 3;
      expect(elevation.heightAt(x - dx, y - dy)).toBe(bp.heightAt(cell));
      expect(elevation.heightAt(x + dx, y + dy)).toBe(bp.heightAt(neighbor));
      if (built || bp.heightAt(cell) !== 2) continue;
      const rotation = ([0, 1, 2, 3] as const).find((r) => outdoorConnectorTarget(neighbor, r) === cell)!;
      const pocket = starterPocket(true);
      pocket.outdoor = { 'wood-stairs': 1 };
      if (!garden.tendOutdoor(ground, pocket, lower, '0', 'place-outdoor', neighbor, 'wood-stairs', rotation).ok)
        continue;
      built = true;
      const stairs = movement();
      expect(stairs.segment(upper, lower)).toBe(true);
      expect(stairs.segment(lower, upper)).toBe(true);
      expect(garden.tendOutdoor(ground, pocket, lower, '0', 'lift-outdoor', neighbor, 'wood-stairs', rotation).ok).toBe(
        true,
      );
      expect(pocket.outdoor).toEqual({ 'wood-stairs': 1 });
      expect(movement().segment(lower, upper)).toBe(false);
    }
    expect(built).toBe(true);
  });
}
