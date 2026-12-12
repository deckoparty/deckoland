import { expect, test } from 'bun:test';
import {
  arrangeBag,
  decodeBag,
  farmItemChoice,
  ITEM_LABEL,
  type Item,
  itemCount,
  itemTool,
  QUICK_COUNT,
} from '../../src/client/ui/inventory';
import { CROP_IDS } from '../../src/shared/farming';
import { OUTDOOR_IDS, outdoorKey } from '../../src/shared/outdoor-catalog';
import { canSpend, pocketSchema, starterPocket } from '../../src/shared/pocket';
import { buyItem } from '../../src/shared/shop';

test('A island gives seeds but no free shop furniture; normalizing old saves keeps their counts', () => {
  const pocket = starterPocket(true);
  for (const key of ['saplings', 'benches', 'mats', 'flowers', 'fences', 'lanterns', 'mailboxes'] as const) {
    expect(pocket[key]).toBe(0);
  }
  expect(canSpend(pocket, 'place-fence')).toBe(false);
  const who = { coins: 8, pocket, bought: false, potted: false };
  expect(buyItem(who, 'fence', true).ok).toBe(true);
  expect(canSpend(pocket, 'place-fence')).toBe(true);
  expect(who.coins).toBe(2);
  expect(pocketSchema.parse(starterPocket()).benches).toBe(3);
});

test('the first quick row is empty even after buying a tool; saved slots survive a reload', () => {
  const state = { pocket: starterPocket(true), coins: 8, harvest: 0, fruit: 0, fish: 0, bought: false, potted: false };
  const load = (raw: unknown) => arrangeBag(decodeBag(raw), (key) => itemCount(state, key));
  const emptyRow = Array(QUICK_COUNT).fill(null);
  expect(load(undefined).slice(0, QUICK_COUNT)).toEqual(emptyRow);
  expect(buyItem(state, 'rod', true).ok).toBe(true);
  const bag = load(undefined);
  expect(bag.slice(0, QUICK_COUNT)).toEqual(emptyRow);
  expect(bag.slice(QUICK_COUNT)).toContain('rod');
  const saved = [...emptyRow];
  saved[QUICK_COUNT - 1] = 'rod';
  expect(load(saved).slice(0, QUICK_COUNT)).toEqual(saved);
});

test('purchased gear and harvest both use the same fixed bag and keep saved cells', () => {
  const state = { pocket: starterPocket(true), harvest: 2, fruit: 0, fish: 0, bought: false, potted: false };
  state.pocket.rods = 1;
  const fromSave = decodeBag(['rod', null, 'rod', 'fake', 'harvest']);
  const bag = arrangeBag(fromSave, (key) => itemCount(state, key));
  expect(bag.slice(0, 6)).toEqual(['rod', null, null, null, 'harvest', 'seeds']);
  expect(bag).toHaveLength(20);
  expect(itemTool(bag[4])).toBeNull();
  expect(itemTool(bag[0])).toBe('rod');
});

test('a newly bought cart takes the first free quick slot so it can be ridden right away', () => {
  const state = { pocket: starterPocket(true), harvest: 0, fruit: 0, fish: 0, bought: false, potted: false };
  state.pocket.carts = 1;
  const bag = arrangeBag(decodeBag(['rod']), (key) => itemCount(state, key));
  expect(bag.indexOf('cart')).toBe(0);
  expect(bag.indexOf('seeds')).toBeGreaterThanOrEqual(5);
  expect(itemTool('cart')).toBeNull();
});

test('named farm stacks use the same bag and spill to pages without moving selected shortcuts', () => {
  const state = {
    pocket: starterPocket(false),
    harvest: 2,
    fruit: 3,
    fish: 4,
    bought: true,
    potted: false,
  };
  Object.assign(state.pocket, { axes: 1, pickaxes: 1, hoes: 1, pathKits: 1, rods: 1, carts: 1, stone: 1, wood: 1 });
  const all = Object.fromEntries(CROP_IDS.map((id) => [id, 1]));
  state.pocket.farm = { seeds: all, produce: all, can: true, sprinklers: 2 };
  const bag = arrangeBag(decodeBag(['rod', 'farm:can', null, 'axe']), (key) => itemCount(state, key));
  expect(bag.slice(0, 5)).toEqual(['rod', 'farm:can', 'cart', 'axe', null]);
  expect(bag.filter(Boolean)).toHaveLength(46);
  expect(bag).toContain('farm:seed:turnip');
  expect(bag).toContain('farm:produce:turnip');
  expect(decodeBag(bag)).toEqual(bag);
  expect(farmItemChoice('farm:seed:turnip')).toEqual({ op: 'sow', crop: 'turnip' });
  expect(farmItemChoice('farm:produce:turnip')).toBeUndefined();
  expect(itemCount(state, 'farm:sprinkler')).toBe(2);
});

test('all outdoor stacks share the farm bag without displacing saved quick slots', () => {
  const state = { pocket: starterPocket(false), harvest: 1, fruit: 1, fish: 1, bought: true, potted: false };
  Object.assign(state.pocket, { axes: 1, pickaxes: 1, hoes: 1, pathKits: 1, rods: 1, carts: 1, stone: 1, wood: 1 });
  const crops = Object.fromEntries(CROP_IDS.map((id) => [id, 1]));
  state.pocket.farm = { seeds: crops, produce: crops, can: true, sprinklers: 1 };
  state.pocket.outdoor = Object.fromEntries(OUTDOOR_IDS.map((id) => [id, 2]));
  const quick: Item[] = ['outdoor:picnic-basket', 'farm:can', 'cart', 'axe', 'farm:seed:turnip'];
  const bag = arrangeBag(decodeBag(quick), (key) => itemCount(state, key));
  expect(bag.slice(0, 5)).toEqual(quick);
  expect(bag).toEqual(expect.arrayContaining(OUTDOOR_IDS.map(outdoorKey)));
  expect(bag).toEqual(expect.arrayContaining(CROP_IDS.flatMap((id) => [`farm:seed:${id}`, `farm:produce:${id}`])));
  expect(decodeBag(bag)).toEqual(bag);
  expect(itemCount(state, 'outdoor:picnic-basket')).toBe(2);
});

test('a saved pet and every other stack remain available even with five intentionally empty shortcuts', () => {
  const keys = Object.keys(ITEM_LABEL) as Item[];
  const saved = [...Array.from({ length: QUICK_COUNT }, () => null), ...keys];
  const slots = arrangeBag(decodeBag(saved), () => 1);
  expect(slots.slice(0, QUICK_COUNT)).toEqual(saved.slice(0, QUICK_COUNT));
  expect(slots.slice(QUICK_COUNT)).toEqual(keys);
  expect(slots).toContain('chameleon');
});
