import { expect, test } from 'bun:test';
import { type Catches, FISH, type Fishing } from '../../src/shared/fishing';
import { fishingAction } from '../../src/shared/fishing-action';
import { newGrowth } from '../../src/shared/growth';
import { starterPocket } from '../../src/shared/pocket';
import { legacyWalkable } from '../../src/shared/walkable';

const water = { x: 510, y: 1350 };
const bank = { x: 510, y: 1290 };
const context = { actor: bank, now: 199_000, walking: legacyWalkable, rodRequired: true };
const cast = { type: 'cast', target: water } as const;
const reel = { type: 'reel' } as const;
const fresh = () => ({
  ...newGrowth(),
  fishing: null as Fishing | null,
  fish: 0,
  catches: {} as Catches,
  pocket: starterPocket(true),
});

test('requires a rod on finished islands and keeps the current line on a duplicate cast', () => {
  const state = fresh();
  expect(fishingAction(state, context, cast)).toEqual({ ok: false, message: '낚싯대가 필요해요.' });
  expect(state.fishing).toBeNull();
  expect(fishingAction(state, { ...context, rodRequired: false }, cast).ok).toBe(true);
  const line = state.fishing!;
  expect(fishingAction(state, { ...context, now: line.biteAt }, reel).ok).toBe(false);
  expect(state.fishing).toBe(line);
  state.pocket.rods = 1;
  expect(fishingAction(state, { ...context, now: line.until }, cast)).toEqual({
    ok: false,
    message: '이미 낚싯줄을 던졌어요.',
  });
  expect(state.fishing).toBe(line);
  expect(fishingAction(state, { ...context, now: line.until + 1 }, cast).ok).toBe(true);
  expect(state.fishing?.castAt).toBe(line.until + 1);
});

test('a missed or cancelled reel spends the line without growth; a bite pays once', () => {
  const state = fresh();
  state.pocket.rods = 1;
  expect(fishingAction(state, context, { type: 'cast', target: bank }).ok).toBe(false);
  expect(fishingAction(state, context, cast).ok).toBe(true);
  const bite = { ...context, now: state.fishing!.biteAt };
  expect(fishingAction(state, { ...bite, now: bite.now - 1 }, reel).ok).toBe(false);
  expect(state.fishing).toBeNull();
  expect(fishingAction(state, context, cast).ok).toBe(true);
  expect(fishingAction(state, { ...bite, actor: { x: bank.x, y: bank.y - 120 } }, reel).ok).toBe(false);
  expect(state.fishing).toBeNull();
  expect(fishingAction(state, context, cast).ok).toBe(true);
  expect(fishingAction(state, context, { type: 'cancel-fishing' }).ok).toBe(true);
  expect(fishingAction(state, bite, reel).ok).toBe(false);
  expect(state).toMatchObject({ fish: 0, catches: {}, xp: 0, hunger: 70 });

  expect(fishingAction(state, context, cast).ok).toBe(true);
  const species = state.fishing!.species!;
  expect(fishingAction(state, bite, reel)).toEqual({ ok: true, message: `${FISH[species].name} 한 마리를 잡았어요!` });
  expect(fishingAction(state, bite, reel).ok).toBe(false);
  expect(state).toMatchObject({ fish: 1, catches: { [species]: 1 }, xp: 16, hunger: 78, fishing: null });
});
