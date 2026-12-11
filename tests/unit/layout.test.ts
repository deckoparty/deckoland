import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { plan, visibleLine } from '../../src/client/world';
import { cellAt, cellCenter, emptyGround } from '../../src/shared/gardening';
import { HARBOR } from '../../src/shared/island';
import { legacyLayout, loadLayout } from '../../src/shared/layout';
import { houseMailbox, MAIL_REACH } from '../../src/shared/mail';
import { type MapRecipe, mapRecipeSchema } from '../../src/shared/map-recipe';
import { villageMap } from '../../src/shared/village';

const recipe: MapRecipe = { version: 1, seed: '0123456789abcdeffedcba9876543210' };
const other: MapRecipe = { version: 1, seed: '1234567890abcdef1234567890abcdef' };

test('V1 keeps the same geometry and starter cell IDs across loads', () => {
  const a = loadLayout(recipe);
  const b = loadLayout({ ...recipe });
  const signature = ({
    terrain: { shore: _westernExtension, gardenShore: shore, places, ...core },
    garden,
  }: typeof a) => {
    const { west: _coast, ...originalPlaces } = places;
    return createHash('sha256')
      .update(JSON.stringify([{ shore, ...core, places: originalPlaces }, [...garden.WILD_TREES], garden.WEEDS]))
      .digest('hex');
  };
  // The additional land west of the original grid does not change v1's editable island or starter cells.
  expect(signature(a)).toBe('68934a2a1e18023c421ad293f897735c192e3f4d26140530e17057b380ebeaf0');
  expect(signature(b)).toBe(signature(a));
  expect(loadLayout(recipe, a)).toBe(a);
  const c = loadLayout(other, a);
  for (const key of ['shore', 'river', 'pond', 'roots', 'shrubs'] as const)
    expect(c.terrain[key]).not.toEqual(a.terrain[key]);
  expect([...c.garden.WILD_TREES.keys()]).not.toEqual([...a.garden.WILD_TREES.keys()]);
  expect(c.garden.WEEDS).not.toEqual(a.garden.WEEDS);
  expect(loadLayout(undefined, a)).toBe(legacyLayout);
  expect(() => mapRecipeSchema.parse({ ...recipe, version: 4 })).toThrow();
});

test('generated terrain leaves home doors, both river banks and the key destinations accessible', () => {
  for (const spec of [recipe, other, { version: 1, seed: '0'.repeat(32) }] as const) {
    const { terrain, walking, garden } = loadLayout(spec);
    const ground = emptyGround();
    const clear = (x: number, y: number) => walking.clear(x, y) && !garden.blockedByObject(ground, x, y);
    const origin = walking.arrival(villageMap.homes[0]!.door);
    const destinations = ['shop', 'plaza', 'trail', 'north', 'south', 'pond', 'west'].map(
      (name) => terrain.places[name]!,
    );
    for (const goal of [...destinations, HARBOR, ...villageMap.homes.map(({ door }) => walking.arrival(door))]) {
      expect(clear(goal.x, goal.y)).toBe(true);
      const route = plan(origin, goal, clear);
      expect(route.at(-1)).toEqual(goal);
      expect(route.every((step, i) => visibleLine(route[i - 1] ?? origin, step, clear))).toBe(true);
    }
    for (const { door } of villageMap.homes) {
      const box = houseMailbox(door);
      const approach = walking.arrival(box, clear);
      expect(clear(approach.x, approach.y)).toBe(true);
      expect(Math.hypot(approach.x - box.x, approach.y - box.y)).toBeLessThan(MAIL_REACH);
    }
    const { pond } = terrain;
    expect(walking.isWater(pond.x, pond.y)).toBe(true);
    expect(garden.editableCell(cellAt(pond))).toBe(false);
    expect(garden.WILD_TREES.size).toBe(10);
    for (const [i] of garden.WILD_TREES) {
      expect(garden.editableCell(i)).toBe(true);
      const p = cellCenter(i);
      expect(clear(p.x, p.y)).toBe(false);
    }
  }
}, 15_000);
