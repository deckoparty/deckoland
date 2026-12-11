import { expect, test } from 'bun:test';
import { farmAction } from '../../src/shared/farm-action';
import { farmWeather } from '../../src/shared/farm-weather';
import { CROP_IDS, CROPS, emptyFarm, emptyFarmPocket, farmStatus, sprinklerNeighbors } from '../../src/shared/farming';
import { emptyGround, type GroundState, groundSchema, legacyGarden } from '../../src/shared/gardening';
import { cellAt, cellCenter } from '../../src/shared/grid';
import { pocketSchema, starterPocket } from '../../src/shared/pocket';
import { islandDayStart } from '../../src/shared/seasons';
import { buyItem, shopItems } from '../../src/shared/shop';

const dry = () => 'clear' as const;
const time = (day: number) => islandDayStart(day) + 60_000;
const index = cellAt({ x: -1584, y: 918 });
const actor = cellCenter(index);
const adjacent = sprinklerNeighbors(index).find(
  (id) => legacyGarden.editableCell(id) && !legacyGarden.objectAt(emptyGround(), id),
)!;

test('seasonal shop has three different varieties each season and no migration to farm inventory', () => {
  expect(CROP_IDS.length).toBe(12);
  expect(groundSchema.parse({ cells: {}, objects: {} }).farm).toBeUndefined();
  expect(pocketSchema.parse({ seeds: 10, saplings: 0, benches: 0, mats: 0 }).farm).toBeUndefined();
  for (const day of [0, 28, 56, 84]) {
    const shelf = shopItems(false, time(day)).filter(({ id }) => id.startsWith('seed:'));
    expect(shelf).toHaveLength(3);
  }
  const wallet = { coins: 100, pocket: starterPocket(), bought: false, potted: false };
  expect(buyItem(wallet, 'seed:turnip', false, time(0)).ok).toBe(true);
  expect(buyItem(wallet, 'seed:watermelon', false, time(0)).ok).toBe(false);
  expect(buyItem(wallet, 'watering-can', false, time(0)).ok).toBe(true);
  expect(buyItem(wallet, 'watering-can', false, time(0)).ok).toBe(false);
  expect(wallet.pocket.farm).toEqual({ ...emptyFarmPocket(), seeds: { turnip: 1 }, can: true });
});

test('manual water once today, rain alone hydrates tomorrow, and credits arrive only at dawn', () => {
  const ground = emptyGround();
  ground.cells[index] = -3;
  const pocket = starterPocket();
  pocket.farm = { ...emptyFarmPocket(), seeds: { turnip: 1 }, can: true };
  const perform = (day: number, op: string) =>
    farmAction(legacyGarden, ground, pocket, actor, 0, time(day), dry, op, index, 'turnip');
  expect(perform(0, 'sow').ok).toBe(true);
  expect(perform(0, 'sow').ok).toBe(false);
  expect(perform(0, 'water').ok).toBe(true);
  expect(perform(0, 'water').ok).toBe(false);
  expect(perform(1, 'reap').ok).toBe(false);
  expect(farmStatus(ground.farm!, index, time(0), dry)?.growth).toBe(0);
  expect(farmStatus(ground.farm!, index, time(1), dry)?.growth).toBe(1);
  const rainNext = (day: number) => (day === 1 ? 'rain' : 'clear');
  expect(farmStatus(ground.farm!, index, time(1), rainNext)).toMatchObject({ growth: 1, watered: true });
  expect(farmStatus(ground.farm!, index, time(2), rainNext)?.ready).toBe(true);
  expect(farmAction(legacyGarden, ground, pocket, actor, 0, time(2), rainNext, 'reap', index, null).ok).toBe(true);
  expect(pocket.farm.produce.turnip).toBe(1);
  expect(perform(2, 'reap').ok).toBe(false);
  expect(ground.cells[index]).toBe(-3);
});

test('seasons pause instead of killing crops; snow cannot irrigate winter crops', () => {
  const f = emptyFarm();
  f.crops[index] = { id: 'turnip', through: 27, growth: 0, wet: 27 };
  expect(farmStatus(f, index, time(29), () => 'rain')).toMatchObject({ growth: 1, dormant: true, ready: false });
  expect(farmStatus(f, index, time(113), () => 'rain')).toMatchObject({ growth: 2, dormant: false, ready: true });
  f.crops[index] = { id: 'radish', through: 84, growth: 0 };
  expect(farmStatus(f, index, time(90), () => 'snow')).toMatchObject({ growth: 0, watered: false, ready: false });
  expect(CROPS.watermelon.days).toBeGreaterThan(CROPS.tomato.days);
});

test('sprinklers water exactly eight adjacent cells, without retroactive credit or theft', () => {
  const ground = emptyGround();
  ground.cells[index] = -3;
  const pocket = starterPocket();
  pocket.farm = { ...emptyFarmPocket(), seeds: { turnip: 1 }, sprinklers: 1 };
  expect(sprinklerNeighbors(index)).toHaveLength(8);
  expect(sprinklerNeighbors(index)).not.toContain(index);
  expect(farmAction(legacyGarden, ground, pocket, actor, 0, time(0), dry, 'sow', index, 'turnip').ok).toBe(true);
  const atSprinkler = cellCenter(adjacent);
  expect(
    farmAction(legacyGarden, ground, pocket, atSprinkler, 0, time(2), dry, 'place-sprinkler', adjacent, null).ok,
  ).toBe(true);
  expect(farmStatus(ground.farm!, index, time(2), dry)).toMatchObject({ growth: 0, watered: true });
  expect(
    farmAction(legacyGarden, ground, pocket, atSprinkler, 1, time(3), dry, 'lift-sprinkler', adjacent, null).ok,
  ).toBe(false);
  expect(
    farmAction(legacyGarden, ground, pocket, atSprinkler, 0, time(3), dry, 'lift-sprinkler', adjacent, null).ok,
  ).toBe(true);
  expect(groundSchema.parse(JSON.parse(JSON.stringify(ground))).farm).toEqual(ground.farm);
  expect(farmStatus(ground.farm!, index, time(4), dry)).toMatchObject({ growth: 2, watered: false, ready: true });
  expect(pocket.farm.sprinklers).toBe(1);
});

test('canonical weather changes by game day without consulting visual settings', () => {
  expect(farmWeather(0)).toBe('clear');
  expect(farmWeather(1)).toBe('rain');
  expect(farmWeather(85)).not.toBe('rain');
});

test('a farm cell in a furnishing footprint prevents placement without consuming stock', () => {
  const anchor = index;
  const covered = cellAt({ x: actor.x, y: actor.y + 36 });
  const stand = { x: actor.x + 44, y: actor.y };
  const pocket = starterPocket();
  pocket.outdoor = { 'cliff-rail': 1 };
  const place = (ground: GroundState) =>
    legacyGarden.tendOutdoor(ground, pocket, stand, '0', 'place-outdoor', anchor, 'cliff-rail', 1);
  for (const farm of [
    { crops: { [covered]: { id: 'turnip', owner: 0, through: 0, growth: 0 } }, sprinklers: {} },
    { crops: {}, sprinklers: { [covered]: { start: 0, owner: 0 } } },
  ]) {
    // Preserve occupancy even if an older save omitted the crop's tilled-underlay cell.
    const ground = groundSchema.parse({ ...emptyGround(), farm });
    expect(place(ground).ok).toBe(false);
    expect(ground.outdoor).toBeUndefined();
    expect(pocket.outdoor).toEqual({ 'cliff-rail': 1 });
  }
  expect(place(emptyGround()).ok).toBe(true);
  expect(pocket.outdoor).toEqual({});
});

test('crop and sprinkler operations cannot spend stock on the second cell of saved outdoor furniture', () => {
  const covered = cellAt({ x: actor.x, y: actor.y + 36 });
  const at = cellCenter(covered);
  const ground = groundSchema.parse({
    ...emptyGround(),
    cells: { [covered]: -3 },
    outdoor: { [index]: { id: 'cliff-rail', anchor: index, rotation: 1, ownerId: '0' } },
  });
  const pocket = starterPocket();
  const farmStock = { ...emptyFarmPocket(), seeds: { turnip: 1 }, sprinklers: 1 };
  pocket.farm = farmStock;
  const farm = (op: 'sow' | 'place-sprinkler') =>
    farmAction(legacyGarden, ground, pocket, at, 0, time(0), dry, op, covered, 'turnip');
  expect(farm('sow').ok).toBe(false);
  expect(farm('place-sprinkler').ok).toBe(false);
  expect(pocket.farm).toEqual(farmStock);
  expect(ground.farm).toBeUndefined();
  expect(
    legacyGarden.tendOutdoor(ground, pocket, { x: actor.x + 44, y: actor.y }, '0', 'lift-outdoor', covered, null, 0).ok,
  ).toBe(true);
  expect(farm('sow').ok).toBe(true);
  expect(ground.farm?.crops[covered]?.id).toBe('turnip');
});
