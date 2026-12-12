import { describe, expect, test } from 'bun:test';
import { moveAgainstObstacles, movementPoint, movementTurns } from '../../src/client/movement';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { loadLayout } from '../../src/shared/layout';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

describe('footpoint contact', () => {
  test('controls clear ground normally and cannot tunnel through a solid strip', () => {
    expect(moveAgainstObstacles({ x: 3, y: 4 }, 8, -3, () => true)).toMatchObject({ x: 11, hit: false });
    const wall = (x: number) => x <= 0 || x >= 3;
    const hit = moveAgainstObstacles({ x: -5, y: 8 }, 18, 0, wall);
    expect(hit).toMatchObject({ hit: true, y: 8 });
    expect(hit.x).toBeGreaterThan(-0.1);
    expect(hit.x).toBeLessThanOrEqual(0);
    const outward = moveAgainstObstacles(hit, -4, 0, wall);
    expect(outward.hit).toBe(false);
    expect(outward.x).toBeCloseTo(hit.x - 4);
  });

  test('oblique input keeps its along-wall component but never adds speed', () => {
    const wall = (x: number) => x <= 0;
    const glancing = moveAgainstObstacles({ x: -2, y: 0 }, 7, -6, wall);
    expect(glancing.hit).toBe(true);
    expect(glancing.x).toBeLessThanOrEqual(0);
    expect(glancing.y).toBeLessThan(-5.8);
    expect(Math.hypot(glancing.x + 2, glancing.y)).toBeLessThanOrEqual(Math.hypot(7, 6));
  });

  test('a shallow stick angle slides both ways, even after settling flush against a wall', () => {
    const wall = (x: number) => x <= 0;
    for (const dy of [-0.4, -0.2, 0.2, 0.4]) {
      const p = moveAgainstObstacles({ x: 0, y: 5 }, 2, dy, wall);
      expect(p.x).toBeLessThanOrEqual(0);
      expect((p.y - 5) / dy).toBeGreaterThanOrEqual(1);
    }
  });

  test('a near-centre hit rounds a root but an exact head-on hit stays centred', () => {
    for (const y of [-1, 0, 1]) {
      let p = { x: -25, y };
      const clear = (x: number, y: number) => Math.hypot(x, y) >= 18;
      for (let i = 0; i < 32; i++) {
        p = moveAgainstObstacles(p, 3, 0, clear);
        expect(clear(p.x, p.y)).toBe(true);
      }
      if (y) expect(p.y * y).toBeGreaterThan(17);
      else expect(p.y).toBe(0);
    }
  });

  test('walks around a curved root even with cardinal input', () => {
    const clear = (x: number, y: number) => Math.hypot(x, y) >= 18;
    let position = { x: -33, y: 12 };
    let contact = false;
    for (let i = 0; i < 39; i++) {
      const next = moveAgainstObstacles(position, 2.2, 0, clear);
      contact ||= next.hit;
      expect(clear(next.x, next.y)).toBe(true);
      expect(Math.hypot(next.x - position.x, next.y - position.y)).toBeLessThanOrEqual(2.21);
      expect(next.x).toBeGreaterThanOrEqual(position.x);
      position = next;
    }
    expect(contact).toBe(true);
    expect(position.x).toBeGreaterThan(5);
    expect(position.y).toBeGreaterThan(17);
  });

  test('wedges and curves never turn a glancing correction into a speed boost', () => {
    const clear = (x: number, y: number) =>
      x >= -30 &&
      x <= 30 &&
      y >= -30 &&
      y <= 30 &&
      Math.hypot(x + 4, y + 3) > 13 &&
      !(x > 9 && x < 20 && y >= -10 && y <= 20);
    let seed = 86421;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let p = { x: -29, y: -28 };
    for (let i = 0; i < 2000; i++) {
      const angle = random() * Math.PI * 2;
      const length = random() * 7.5;
      const next = moveAgainstObstacles(p, length * Math.cos(angle), length * Math.sin(angle), clear);
      expect(clear(next.x, next.y)).toBe(true);
      expect(Math.hypot(next.x - p.x, next.y - p.y)).toBeLessThanOrEqual(length + 0.000001);
      p = next;
    }
  });

  test('keeps the bend between reports even when one frame rounds the entire corner', () => {
    const layout = loadLayout(TERRAIN_PRESETS[0]!.recipe);
    const clear = (x: number, y: number) => layout.walking.footing(x, y, [0]);
    const move = createElevationMovement(layout.terrain.elevation!, {}, clear);
    for (const frames of [1, 6, 48]) {
      const start = { x: 498, y: 423 };
      const trail = [start];
      let p = start;
      for (let frame = 0; frame < frames; frame++) {
        p = moveAgainstObstacles(p, -9 / frames, 9 / frames, clear, move.manualStep, trail);
      }
      const end = movementPoint(p, clear);
      expect(move.segment(start, end)).toBe(false);
      const turns = movementTurns(trail, end, move.segment)!;
      expect(turns.length).toBeGreaterThan(0);
      let from = start;
      for (const to of [...turns, end]) {
        expect(move.segment(from, to)).toBe(true);
        from = to;
      }
      expect(movementTurns(trail, { x: 498, y: 435 }, move.segment)).toBeUndefined();
    }
  });

  test('wire rounding keeps feet outside the inclusive edge of a placed object', () => {
    expect(movementPoint({ x: 461.999, y: 430.18 }, (x) => x < 462)).toEqual({ x: 461.9, y: 430.2 });
  });

  test('does not twitch inside a blocked corner', () => {
    const clear = (x: number, y: number) => x <= 0 && y <= 0;
    const once = moveAgainstObstacles({ x: -2, y: -2 }, 18, 18, clear);
    let p = once;
    for (let i = 0; i < 24; i++) p = moveAgainstObstacles(p, 3, 3, clear);
    expect(clear(p.x, p.y)).toBe(true);
    expect(Math.hypot(p.x - once.x, p.y - once.y)).toBeLessThan(0.06);
  });
});
