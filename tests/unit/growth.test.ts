import { describe, expect, test } from 'bun:test';
import {
  award,
  beginWalk,
  careBonus,
  eat,
  endWalk,
  levelFor,
  levelProgress,
  loadGrowth,
  MAX_LEVEL,
  newGrowth,
  settleGrowth,
  WALK_CAP_MINUTES,
  xpAt,
} from '../../src/shared/growth';

describe('level curve', () => {
  test('is monotonic, starts at 1 and tops out at 999', () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(xpAt(2) - 1)).toBe(1);
    expect(levelFor(xpAt(2))).toBe(2);
    let last = 0;
    for (let level = 1; level <= MAX_LEVEL; level++) {
      expect(xpAt(level)).toBeGreaterThanOrEqual(last);
      expect(levelFor(xpAt(level))).toBe(level);
      last = xpAt(level);
    }
    expect(levelFor(Number.MAX_SAFE_INTEGER)).toBe(MAX_LEVEL);
    expect(levelProgress(xpAt(MAX_LEVEL)).level).toBe(MAX_LEVEL);
  });
});

describe('needs', () => {
  test('hunger and affection fall with time and never below zero', () => {
    const g = { ...newGrowth(), growthAt: 1000 };
    settleGrowth(g, 1000 + 15 * 60_000);
    expect(g.hunger).toBeCloseTo(69);
    expect(g.affection).toBeCloseTo(49.5);
    settleGrowth(g, 1000 + 1000 * 3600_000);
    expect(g).toMatchObject({ hunger: 0, affection: 0 });
  });

  test('a well cared for Decko learns faster', () => {
    expect(careBonus({ hunger: 100, affection: 100 })).toBe(1.5);
    expect(careBonus({ hunger: 0, affection: 0 })).toBe(0.5);
  });

  test('gathering feeds the Decko and earns experience', () => {
    const g = { ...newGrowth(), hunger: 10, growthAt: 5 };
    const gain = award(g, 'fish', 5);
    expect(gain.xp).toBeGreaterThan(0);
    expect(g.hunger).toBe(18);
    expect(g.xp).toBe(gain.xp);
  });

  test('a walk pays by real time, once, and is capped', () => {
    const g = { ...newGrowth(), growthAt: 1 };
    beginWalk(g, 1);
    beginWalk(g, 2);
    expect(endWalk(g, 1 + 20_000)).toBeNull();
    expect(g.walkAt).toBe(0);
    beginWalk(g, 100);
    const done = endWalk(g, 100 + 10 * 60_000)!;
    expect(done.minutes).toBe(10);
    expect(g.affection).toBeGreaterThan(50);
    expect(endWalk(g, 100 + 20 * 60_000)).toBeNull();
    beginWalk(g, 1);
    expect(endWalk(g, 1 + 100 * 3600_000)!.minutes).toBe(WALK_CAP_MINUTES);
  });
});

test('damaged saves fall back to a fresh Decko', () => {
  expect(loadGrowth({ xp: 'x', hunger: -4, affection: 900 })).toMatchObject({ xp: 0, hunger: 0, affection: 100 });
});

test('eating fills hunger without experience and stops when full', () => {
  const g = newGrowth();
  g.hunger = 50;
  expect(eat(g, 'fish', 1000)).toBe(9);
  expect(g.hunger).toBe(59);
  expect(g.xp).toBe(0);
  g.hunger = 98;
  expect(eat(g, 'fruit', 1000)).toBe(2);
  expect(eat(g, 'fruit', 1000)).toBe(0);
});
