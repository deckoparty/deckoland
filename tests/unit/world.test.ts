// The original Tiled-map boundaries and the additional painted scenery footprints.
import { describe, expect, test } from 'bun:test';
import { clear, isWater, plan, riverBounds, visibleLine } from '../../src/client/world';
import { houseFootprint, onIsland } from '../../src/shared/island';
import { brushesShrub, scenery } from '../../src/shared/scenery';
import { villageMap } from '../../src/shared/village';
import { arrival, BRIDGE_LANDING } from '../../src/shared/walkable';
import * as legacy from './legacy-reference';

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('walking rules over the Tiled map', () => {
  const { x: xmin, w: boundsWidth, h: boundsHeight } = villageMap.bounds;

  test('expands the island without moving legacy coordinates or the east edge', () => {
    expect(xmin).toBeLessThan(legacy.XMIN);
    expect(villageMap.width).toBe(legacy.W);
    expect(villageMap.bounds.y).toBeLessThan(-400);
    expect(boundsWidth + xmin).toBe(legacy.W);
    expect(boundsHeight).toBeGreaterThan(legacy.H * 2);
  });

  test('river edges interpolate identically to the sampled banks', () => {
    // The extension keeps saved cells and the original river crossing aligned.
    for (let y = 0; y <= legacy.H; y += 0.25) {
      const [l, r] = riverBounds(y);
      const [L, R] = legacy.riverBounds(y);
      expect(Math.abs(l - L)).toBeLessThan(1e-9);
      expect(Math.abs(r - R)).toBeLessThan(1e-9);
    }
  });

  test('keeps the legacy water boundaries except the wider connected bridge landing', () => {
    const random = seeded(7);
    const samples: [number, number][] = [];
    for (let x = xmin + 6; x < legacy.W; x += 6) for (let y = 6; y < legacy.H; y += 6) samples.push([x, y]);
    for (let i = 0; i < 20000; i++) samples.push([xmin + random() * boundsWidth, random() * legacy.H]);
    let walkable = 0;
    for (const [x, y] of samples) {
      if (!onIsland(x, y)) expect(isWater(x, y)).toBe(true);
      else if (
        x < BRIDGE_LANDING.x ||
        x > BRIDGE_LANDING.x + BRIDGE_LANDING.w ||
        y < BRIDGE_LANDING.y ||
        y > BRIDGE_LANDING.y + BRIDGE_LANDING.h
      )
        expect(isWater(x, y)).toBe(legacy.isWater(x, y));
      else expect(isWater(x, y)).toBe(false);
      if (clear(x, y)) walkable++;
    }
    expect(walkable).toBeGreaterThan(samples.length * 0.6);
    expect(clear(1052, 510)).toBe(true);
    expect(clear(483, 787)).toBe(true); // No invisible fence in the new meadow.
  });

  test('the bridge deck spans the whole river at its height', () => {
    const { bridge } = villageMap;
    const midY = bridge.y + bridge.h / 2;
    const [left, right] = riverBounds(midY);
    expect(left).toBeGreaterThanOrEqual(bridge.x);
    expect(right).toBeLessThanOrEqual(bridge.x + bridge.w);
    expect(clear(bridge.x + bridge.w / 2, midY)).toBe(true);
    // Just upstream of the bridge the same river is water again.
    const upstream = BRIDGE_LANDING.y - 12;
    const [l2, r2] = riverBounds(upstream);
    expect(isWater(l2 + 3, upstream)).toBe(true);
    expect(clear(l2 + 3, upstream)).toBe(false);
    expect(isWater(r2 - 3, upstream)).toBe(true);
  });

  test('plans a walkable route from home to the farm and to the far orchard', () => {
    for (const spot of [
      villageMap.places.farm!,
      villageMap.places.picnic!,
      villageMap.places.north!,
      villageMap.places.south!,
      villageMap.places.pond!,
      villageMap.places.plaza!,
    ]) {
      const goal = arrival(spot);
      const route = plan(villageMap.homes[0]!.door, goal);
      expect(route.length).toBeGreaterThan(0);
      for (let i = 1; i < route.length; i++) expect(visibleLine(route[i - 1]!, route[i]!)).toBe(true);
      const last = route.at(-1)!;
      expect(Math.hypot(last.x - goal.x, last.y - goal.y)).toBeLessThan(8);
    }
  });

  test('bushes admit walkers into the rustling fringe but protect their stems', () => {
    for (const name of ['village-shrub-path', 'village-shrub-farm', 'river-east-shrub']) {
      const prop = scenery.find((s) => s.name === name)!;
      expect(clear(prop.x, prop.y)).toBe(false);
      expect(
        [0.7, -0.7].some((dx) => {
          const x = prop.x + dx * prop.rx;
          return clear(x, prop.y) && brushesShrub(x, prop.y);
        }),
      ).toBe(true);
      const route = plan(villageMap.homes[0]!.door, prop);
      expect(route.length).toBeGreaterThan(0);
      expect(route.every((p) => clear(p.x, p.y))).toBe(true);
      expect(Math.hypot(route.at(-1)!.x - prop.x, route.at(-1)!.y - prop.y)).toBeLessThan(50);
    }
    for (const home of villageMap.homes) {
      const spawn = arrival(home.door);
      expect(clear(spawn.x, spawn.y)).toBe(true);
    }
  });

  test('empty home lots are walkable and the new homes are reachable across the western shore', () => {
    const slots = villageMap.homes.map(({ slot }) => slot);
    for (const { door, slot } of villageMap.homes) {
      const home = houseFootprint(door);
      const x = home.x + home.w / 2;
      const y = home.y + home.h / 2;
      expect(clear(x, y, [])).toBe(true);
      expect(clear(x, y, [slot])).toBe(false);
      if (slot < 4) continue;
      expect(door.x).toBeLessThan(legacy.XMIN);
      const route = plan(villageMap.homes[0]!.door, door, (a, b) => clear(a, b, slots));
      expect(route.at(-1)).toEqual(door);
    }
  });

  test('an unreachable goal still routes to the nearest open ground', () => {
    const block = houseFootprint(villageMap.homes[0]!.door);
    const route = plan(villageMap.homes[0]!.door, { x: block.x + block.w / 2, y: block.y + block.h / 2 });
    expect(route.length).toBeGreaterThan(0);
    const last = route.at(-1)!;
    expect(clear(last.x, last.y)).toBe(true);
    expect(Math.hypot(last.x - block.x - block.w / 2, last.y - block.y - block.h / 2)).toBeLessThan(
      (block.w + block.h) / 2,
    );
  });
});
