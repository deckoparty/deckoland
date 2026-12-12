import { expect, test } from 'bun:test';
import { ButterflyWalk, LANDING_SECONDS, MEET_RADIUS, WINGS } from '../../src/client/butterfly-walk';
import { distance, plan } from '../../src/client/world';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { emptyGround } from '../../src/shared/gardening';
import { loadLayout } from '../../src/shared/layout';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { HOME_SPOTS, villageMap } from '../../src/shared/village';

const places = {
  farm: villageMap.places.farm!,
  trail: villageMap.places.trail!,
  south: villageMap.places.south!,
  home: HOME_SPOTS[0]!,
};
const field = { places, feet: places.farm, day: 0, still: true, dt: LANDING_SECONDS };

test('landing takes one uninterrupted rest; walking, leaving and opening a panel each cancel it', () => {
  const walk = new ButterflyWalk();
  const half = { ...field, dt: LANDING_SECONDS / 2 };
  expect(walk.step({ ...field, still: false }, 0)).toBeNull();
  walk.step(half, 1);
  expect(walk.progress).toBeCloseTo(0.5);
  walk.step({ ...field, still: false }, 2);
  expect(walk.progress).toBe(0);
  walk.step(half, 3);
  walk.step({ ...field, feet: { x: field.feet.x + MEET_RADIUS, y: field.feet.y } }, 4);
  expect(walk.waiting).toBe(-1);
  walk.step(half, 5);
  walk.pause();
  expect(walk.step(half, 6)).toBeNull();
  expect(walk.step(half, 7)).toBe('met');
  expect(walk.lastGuest).toBe(0);
  expect(walk.step(field, 8)).toBeNull();
  expect(walk.page).toEqual({ met: 1, homeDay: null });
});

test('a partial walk survives a day change; only the local door finishes it, once per island day', () => {
  const walk = new ButterflyWalk();
  walk.step({ ...field, feet: places.south }, 1);
  const resumed = new ButterflyWalk();
  resumed.restore(JSON.parse(JSON.stringify(walk.page)));
  expect(resumed.lastGuest).toBe(-1);
  expect(resumed.step({ ...field, day: 5 }, 1)).toBe('met');
  expect(resumed.step({ ...field, day: 5, feet: places.home }, 2)).toBeNull();
  expect(resumed.step({ ...field, day: 5, feet: places.trail }, 3)).toBe('met');
  expect(resumed.together).toBe(true);
  expect(resumed.finished).toBe(false);
  expect(resumed.step({ ...field, day: 5, feet: HOME_SPOTS[1]! }, 4)).toBeNull();
  const home = { ...field, day: 5, feet: places.home };
  expect(resumed.step(home, 5)).toBe('home');
  expect(resumed.page).toEqual({ met: 7, homeDay: 5 });
  walk.restore(resumed.page);
  expect(walk.step(home, 6)).toBeNull();
  expect(walk.step({ ...field, day: 4 }, 7)).toBeNull();
  expect(walk.step({ ...field, day: 6 }, 8)).toBe('new');
  expect(walk.page).toEqual({ met: 0, homeDay: null });
});

test('malformed device data cannot finish a walk or transfer an in-flight effect', () => {
  const walk = new ButterflyWalk();
  walk.step(field, 0);
  for (const met of [-1, 0.5, 8, '7', null]) {
    walk.restore({ met, homeDay: 42 });
    expect(walk.page).toEqual({ met: 0, homeDay: null });
    expect(walk.lastArrival).toBe(-Infinity);
  }
  walk.restore({ met: 7, homeDay: 'yesterday' });
  expect(walk.finished).toBe(false);
});

// Include the old island and the old generated terrain: the journal uses each recipe's actual places.
for (const preset of [
  undefined,
  { name: 'v3', recipe: { version: 3, seed: '12345678'.repeat(4) } as const },
  ...TERRAIN_PRESETS,
]) {
  test(`the butterfly circuit can be walked on ${preset?.name ?? 'the original island'}`, () => {
    const { terrain, garden, walking } = loadLayout(preset?.recipe);
    const ground = emptyGround();
    const clear = (x: number, y: number) => walking.clear(x, y, [0]) && !garden.blockedByObject(ground, x, y);
    const edges = terrain.elevation ? createElevationMovement(terrain.elevation, ground, clear) : undefined;
    const door = HOME_SPOTS[0]!;
    let from = walking.arrival(door, clear);
    for (const destination of [...WINGS.map(({ place }) => terrain.places[place]!), door]) {
      const route = plan(from, destination, clear, edges?.segment);
      expect(route.length).toBeGreaterThan(0);
      if (edges) expect(route.every((p, i) => edges.segment(route[i - 1] ?? from, p))).toBe(true);
      from = route.at(-1)!;
      expect(distance(from, destination)).toBeLessThan(destination === door ? 46 : MEET_RADIUS);
    }
  });
}
