import { expect, test } from 'bun:test';
import {
  canCast,
  castLine,
  catchesSchema,
  collectFish,
  FISH,
  FISH_IDS,
  fishingPhase,
  reelLine,
} from '../../src/shared/fishing';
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
    for (let t = 1; t < 100; t++) {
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
