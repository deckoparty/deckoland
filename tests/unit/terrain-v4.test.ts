import { expect, test } from 'bun:test';
import { plan, visibleLine } from '../../src/client/world';
import { emptyGround } from '../../src/shared/gardening';
import { HARBOR } from '../../src/shared/island';
import { loadLayout } from '../../src/shared/layout';
import { CURRENT_ISLAND_VERSION, mapRecipeSchema, TERRAIN_FAMILIES, upgradeMap } from '../../src/shared/map-recipe';
import { HOME_SPOTS, villageMap } from '../../src/shared/village';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';

test('v4 joins normal layout using the existing stable grid, but is never selected as a default or upgrade', () => {
  const inlet = mapRecipeSchema.parse({ version: 4, seed, family: 'inlet' });
  if (inlet.version !== 4) throw new Error('Expected a v4 test recipe.');
  expect(CURRENT_ISLAND_VERSION).toBe(3);
  expect(upgradeMap({ version: 1, seed })).toEqual({ version: 2, seed, source: 'v1' });
  expect(upgradeMap(inlet)).toBe(inlet);
  const start = loadLayout(inlet);
  expect(loadLayout({ ...inlet }, start)).toBe(start);
  const end = loadLayout({ version: 4, seed, family: 'peninsula' }, start);
  expect(end).not.toBe(start);
  expect(end.terrain.elevation?.blueprint.checksum).not.toBe(start.terrain.elevation?.blueprint.checksum);
  expect(loadLayout({ version: 3, seed }).terrain.elevation).toBeUndefined();
});

test('rounded masks, point elevation, starter vegetation and the real route solver agree on each v4 sample', () => {
  for (const family of TERRAIN_FAMILIES) {
    const { terrain, walking, garden } = loadLayout({ version: 4, seed, family });
    const { blueprint, heightAt, cellCenter } = terrain.elevation!;
    const ground = emptyGround();
    const clear = (x: number, y: number) => walking.clear(x, y) && !garden.blockedByObject(ground, x, y);
    const from = walking.arrival(villageMap.places.plaza!, clear);
    for (const destination of [
      HARBOR,
      ...HOME_SPOTS,
      ...['farm', 'shop', 'trail', 'pond', 'north', 'west', 'south'].map((name) => terrain.places[name]!),
    ]) {
      const goal = walking.arrival(destination, clear);
      expect(heightAt(goal.x, goal.y), `${family} ${JSON.stringify(goal)}`).toBe(0);
      expect(clear(goal.x, goal.y)).toBe(true);
      const route = plan(from, goal, clear);
      expect(route.at(-1), `${family} ${JSON.stringify(goal)}`).toEqual(goal);
      const blocked = route.findIndex((step, i) => !visibleLine(route[i - 1] ?? from, step, clear));
      expect(
        blocked,
        `${family} ${JSON.stringify(goal)} via ${JSON.stringify(route[blocked - 1] ?? from)} to ${JSON.stringify(route[blocked])}`,
      ).toBe(-1);
    }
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
