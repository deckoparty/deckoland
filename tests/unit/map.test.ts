import { describe, expect, test } from 'bun:test';
import rawMap from '../../maps/village.json';
import { FOCUS_MS, GROW_MS, MAX_PLAYERS, POT_PRICE, STARTING_COINS } from '../../src/shared/content';
import { tiledMapSchema } from '../../src/shared/map';
import { ACTION_PLACES, HOME_SPOTS, PLOT_COUNT, POT_SPOTS, villageMap } from '../../src/shared/village';

describe('maps/village.json', () => {
  const map = tiledMapSchema.parse(rawMap);

  test('parses as a Tiled map with the layers the game reads', () => {
    const names = map.layers.map((l) => l.name);
    for (const name of [
      'terrain',
      'west',
      'meta',
      'water',
      'collision',
      'depth',
      'homes',
      'interiors',
      'farm',
      'places',
    ]) {
      expect(names).toContain(name);
    }
  });

  test('has one house per player slot, each with a room', () => {
    expect(villageMap.homes).toHaveLength(MAX_PLAYERS);
    expect(villageMap.rooms).toHaveLength(MAX_PLAYERS);
    for (const home of villageMap.homes) {
      expect(home.roof.length).toBeGreaterThan(4);
      expect(villageMap.rooms.find((r) => r.slot === home.slot)).toBeDefined();
    }
    expect(HOME_SPOTS.slice(0, 4)).toEqual([
      { x: 448, y: 435 },
      { x: -950, y: 411 },
      { x: 1330, y: 151 },
      { x: 1490, y: 913 },
    ]);
    expect(POT_SPOTS[1]).toEqual({ x: -858, y: 411 });
  });

  test('has the shared farm plots in index order', () => {
    expect(villageMap.plots).toHaveLength(PLOT_COUNT);
    expect(PLOT_COUNT).toBe(6);
    expect(villageMap.plots.map((p) => [p.x, p.y])).toEqual([
      [370, 647.5],
      [453, 647.5],
      [535, 647.5],
      [370, 713.5],
      [453, 713.5],
      [535, 713.5],
    ]);
  });

  test('exposes the server action anchors from the same place objects', () => {
    expect(ACTION_PLACES.farm).toEqual({ x: 481, y: 603 });
    expect(ACTION_PLACES.shop).toEqual({ x: 1364, y: 383 });
    expect(villageMap.places.fount).toBeUndefined();
    expect(villageMap.places.farm?.label).toBe('내 텃밭');
    expect(villageMap.places.trail?.label).toBe('과수원길');
  });

  test('has no NPC layer', () => {
    expect(map.layers.map((l) => l.name)).not.toContain('npcs');
  });
});

describe('content tuning', () => {
  test('keeps the prototype timings', () => {
    expect(FOCUS_MS).toBe(60_000);
    expect(GROW_MS).toBe(14_000);
    expect(POT_PRICE).toBe(15);
    expect(STARTING_COINS).toBe(8);
  });
});
