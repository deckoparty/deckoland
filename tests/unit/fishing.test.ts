import { expect, test } from 'bun:test';
import {
  canCast,
  castLine,
  catchesSchema,
  collectFish,
  FISH,
  FISH_IDS,
  fishHabitat,
  fishingPhase,
  fishWeights,
  reelLine,
} from '../../src/shared/fishing';
import { resolveSky } from '../../src/shared/island-sky';
import { ISLAND_DAY_MS, islandDayStart } from '../../src/shared/seasons';
import { legacyWalkable } from '../../src/shared/walkable';

test('the line lands, gives one or two false taps, and catches only on a real bite', () => {
  const { riverBounds, clear } = legacyWalkable;
  const y = 455;
  const [, east] = riverBounds(y);
  const spot = { x: east - 10, y };
  const from = { x: east + 22, y };
  expect(clear(from.x, from.y)).toBe(true);
  expect(canCast(from, spot)).toBe(true);
  const now = 199_000;
  const cast = castLine(from, spot, now)!;
  expect(fishingPhase(cast, now + 100)).toBe('cast');
  expect(fishingPhase(cast, cast.biteAt - 750)).toBe('nibble');
  expect(reelLine(from, cast, cast.biteAt - 750)).toBe(false);
  expect(reelLine(from, cast, cast.biteAt)).toBe(true);
  expect(reelLine(from, cast, cast.until + 1)).toBe(false);
  expect(reelLine({ x: from.x + 145, y }, cast, cast.biteAt)).toBe(false);
  expect(castLine(from, from, now)).toBeNull();
});

test('catch records preserve old generic totals and distinguish all habitats deterministically', () => {
  const inventory = { fish: 3, catches: catchesSchema.parse(undefined) };
  const y = 455;
  const [, east] = legacyWalkable.riverBounds(y);
  const at = { x: east - 10, y };
  const from = { x: east + 25, y };
  for (const water of ['pond', 'sea', 'river'] as const) {
    const walking = { ...legacyWalkable, waterAt: () => water };
    const ids = new Set();
    for (let t = 1; t < 1300; t++) {
      const line = castLine(from, at, t, walking)!;
      expect(line).toEqual(castLine(from, at, t, walking)!);
      ids.add(line.species);
    }
    expect([...ids].sort()).toEqual(FISH_IDS.filter((id) => FISH[id].water === water).sort());
  }
  const hooked = castLine(from, at, 77)!;
  expect(collectFish(inventory, hooked)).toContain(FISH[hooked.species!].name);
  expect(inventory.fish).toBe(4);
  expect(inventory.catches).toEqual({ [hooked.species!]: 1 });
});

test('actual hooked terrain keeps close and far shore, pond edges and the north/south river separate', () => {
  const riverAt = (y: number) => {
    const [left, right] = legacyWalkable.riverBounds(y);
    return { x: (left + right) / 2, y };
  };
  expect(fishHabitat({ x: 510, y: 1322 })).toBeNull();
  expect(fishHabitat({ x: 510, y: 1350 })).toEqual({ water: 'sea', zone: 'shallows' });
  expect(fishHabitat({ x: 510, y: 1375 })).toEqual({ water: 'sea', zone: 'open-shore' });
  expect(fishHabitat({ x: -387, y: -213 })).toEqual({ water: 'pond', zone: 'pond-edge' });
  expect(fishHabitat({ x: -387, y: -265 })).toEqual({ water: 'pond', zone: 'pond-center' });
  expect(fishHabitat(riverAt(455))).toEqual({ water: 'river', zone: 'upstream' });
  expect(fishHabitat(riverAt(760))).toEqual({ water: 'river', zone: 'downstream' });
  for (const species of ['shark', 'whale', 'tuna', 'marlin', 'clownfish'] as const) {
    for (const y of [455, 760])
      expect(
        fishWeights(fishHabitat(riverAt(y))!, { time: 'day', weather: 'rain' }).some((e) => e.id === species),
      ).toBe(false);
    expect(
      fishWeights(fishHabitat({ x: -387, y: -265 })!, { time: 'night', weather: 'snow' }).some((e) => e.id === species),
    ).toBe(false);
  }
});

test('habitat, time and weather independently change probabilities and compose without excluding catches', () => {
  const current = { water: 'sea', zone: 'open-shore' } as const;
  const shallow = { water: 'sea', zone: 'shallows' } as const;
  const day = { time: 'day', weather: 'clear' } as const;
  const night = { time: 'night', weather: 'clear' } as const;
  const rain = { time: 'night', weather: 'rain' } as const;
  const odds = (
    habitat: typeof current | typeof shallow,
    sky: typeof day | typeof night | typeof rain,
    id: 'shark' | 'clownfish',
  ) => {
    const weights = fishWeights(habitat, sky);
    return weights.find((row) => row.id === id)!.weight / weights.reduce((sum, row) => sum + row.weight, 0);
  };
  expect(odds(shallow, day, 'clownfish')).toBeGreaterThan(odds(current, day, 'clownfish') * 2);
  expect(odds(current, day, 'shark')).toBeGreaterThan(odds(shallow, day, 'shark') * 2);
  expect(odds(current, night, 'shark')).toBeGreaterThan(odds(current, day, 'shark'));
  expect(odds(current, rain, 'shark')).toBeGreaterThan(odds(current, night, 'shark'));
  const from = { x: 510, y: 1290 };
  const to = { x: 510, y: 1375 };
  const count = (sky: typeof rain | typeof day) =>
    Array.from({ length: 3000 }, (_, i) => castLine(from, to, islandDayStart(0) + i * 41, legacyWalkable, sky)).filter(
      (line) => line?.species === 'shark',
    ).length;
  expect(count(rain)).toBeGreaterThan(count(day) * 1.55);
});

test('the canonical game clock supplies a distinct midnight catch preference', () => {
  const midnight = islandDayStart(0) + ISLAND_DAY_MS / 24;
  const midday = islandDayStart(0) + ISLAND_DAY_MS / 2;
  expect(resolveSky(midnight).time).toBe('midnight');
  expect(resolveSky(midday).time).toBe('day');
  const sea = fishHabitat({ x: 510, y: 1375 })!;
  const shark = (epoch: number) => fishWeights(sea, resolveSky(epoch)).find(({ id }) => id === 'shark')!.weight;
  expect(shark(midnight)).toBeGreaterThan(shark(midday));
});

test('old saves and in-flight legacy fish retain their IDs, counts and generic total', () => {
  const saved = { fish: 10, catches: catchesSchema.parse({ minnow: 3, flounder: 2, newUnknown: 1, trout: 'oops' }) };
  expect(saved.catches).toEqual({ minnow: 3, flounder: 2 });
  const legacyLine = { x: 510, y: 1350, biteAt: 100, until: 180, species: 'flounder' } as const;
  expect(collectFish(saved, legacyLine)).toContain('넙치');
  expect(saved.catches.flounder).toBe(3);
  expect(collectFish(saved, { x: 510, y: 1350, biteAt: 100, until: 180 })).toContain('물고기');
  expect(saved.fish).toBe(12);
});
