import { expect, test } from 'bun:test';
import { plan } from '../../src/client/world';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { emptyGround } from '../../src/shared/gardening';
import { HARBOR } from '../../src/shared/island';
import { loadLayout } from '../../src/shared/layout';
import { CURRENT_ISLAND_VERSION, mapRecipeSchema, TERRAIN_FAMILIES, upgradeMap } from '../../src/shared/map-recipe';
import { BRIDGE_LANDING, HOME_SPOTS, villageMap } from '../../src/shared/village';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';

test('v4 retains its original family and geometry after the switch to coastal highlands', () => {
  const inlet = mapRecipeSchema.parse({ version: 4, seed, family: 'inlet' });
  if (inlet.version !== 4) throw new Error('Expected a v4 test recipe.');
  expect(CURRENT_ISLAND_VERSION).toBe(6);
  expect(upgradeMap({ version: 1, seed })).toEqual({ version: 2, seed, source: 'v1' });
  expect(upgradeMap(inlet)).toBe(inlet);
  const start = loadLayout(inlet);
  expect(loadLayout({ ...inlet }, start)).toBe(start);
  const end = loadLayout({ version: 4, seed, family: 'peninsula' }, start);
  expect(end).not.toBe(start);
  expect(end.terrain.elevation?.blueprint.checksum).not.toBe(start.terrain.elevation?.blueprint.checksum);
  for (const version of [1, 2, 3] as const) {
    expect(loadLayout({ version, seed }).terrain.elevation).toBeUndefined();
  }
});

test('the whole bridge deck is traversable without opening the river under its southern edge', () => {
  const { x, y, w, h } = BRIDGE_LANDING;
  for (const family of TERRAIN_FAMILIES) {
    const { terrain, walking } = loadLayout({ version: 4, seed, family });
    const { segment } = createElevationMovement(terrain.elevation!, emptyGround(), walking.clear);
    for (const lane of [y + 1, y + h - 1]) {
      const west = { x: x - 14, y: lane };
      const east = { x: x + w + 14, y: lane };
      expect(segment(west, east)).toBe(true);
      expect(segment(east, west)).toBe(true);
    }
    const middle = x + w / 2;
    const bottom = { x: middle, y: y + h - 1 };
    expect(segment({ x: middle, y: y + h / 2 }, bottom)).toBe(true);
    expect(segment(bottom, { x: middle, y: y + h + 1 })).toBe(false);
  }
});

test('rounded masks, point elevation, starter vegetation and the real route solver agree on each v4 sample', () => {
  for (const family of TERRAIN_FAMILIES) {
    const { terrain, walking, garden } = loadLayout({ version: 4, seed, family });
    const { blueprint, heightAt, cellCenter } = terrain.elevation!;
    const ground = emptyGround();
    const clear = (x: number, y: number) => walking.clear(x, y) && !garden.blockedByObject(ground, x, y);
    const { segment } = createElevationMovement(terrain.elevation!, ground, clear);
    const from = walking.arrival(villageMap.places.plaza!, clear);
    for (const destination of [
      HARBOR,
      ...HOME_SPOTS,
      ...['farm', 'shop', 'trail', 'pond', 'north', 'west', 'south'].map((name) => terrain.places[name]!),
    ]) {
      const goal = walking.arrival(destination, clear);
      expect(heightAt(goal.x, goal.y), `${family} ${JSON.stringify(goal)}`).toBe(0);
      expect(clear(goal.x, goal.y)).toBe(true);
      if (destination !== HARBOR) continue; // The blueprint suite floods all starter anchors; exercise the real long route here.
      const route = plan(from, goal, clear, segment);
      expect(route.at(-1), `${family} ${JSON.stringify(goal)}`).toEqual(goal);
      const blocked = route.findIndex((step, i) => !segment(route[i - 1] ?? from, step));
      expect(
        blocked,
        `${family} ${JSON.stringify(goal)} via ${JSON.stringify(route[blocked - 1] ?? from)} to ${JSON.stringify(route[blocked])}`,
      ).toBe(-1);
    }
    const summit = blueprint.ramps.map(({ upper }) => upper).find((id) => blueprint.heightAt(id) === 2)!;
    const high = cellCenter(summit);
    expect(heightAt(high.x, high.y)).toBe(2);
    const uphill = plan(from, high, clear, segment);
    expect(uphill.at(-1), `${family} summit`).toEqual(high);
    expect(uphill.every((step, i) => segment(uphill[i - 1] ?? from, step))).toBe(true);
    const downhill = plan(high, from, clear, segment);
    expect(downhill.at(-1), `${family} descent`).toEqual(from);
    expect(downhill.every((step, i) => segment(downhill[i - 1] ?? high, step))).toBe(true);
    for (const id of blueprint.cellIds) {
      const p = cellCenter(id);
      const tile = blueprint.tileAt(id)!;
      expect(heightAt(p.x, p.y)).toBe(blueprint.heightAt(id));
      expect(walking.waterAt(p.x, p.y)).toBe(
        tile.surface === 'ground' || tile.surface === 'bridge' ? null : tile.surface,
      );
    }
    for (const route of Object.values(blueprint.starterRoutes)) {
      for (const id of route) {
        expect(garden.editableCell(id)).toBe(false);
        expect(garden.objectAt(ground, id)).toBeNull();
      }
    }
  }
}, 20_000);
