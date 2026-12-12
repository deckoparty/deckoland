import { expect, test } from 'bun:test';
import type Phaser from 'phaser';
import { AWaterMotion } from '../../src/client/render/a-water-motion';
import { cellCenter } from '../../src/shared/grid';
import { loadLayout } from '../../src/shared/layout';
import type { Point } from '../../src/shared/map';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

function inkRecorder() {
  let drawn: Point[][] = [];
  let spray: Point[] = [];
  let stroke: Point[] = [];
  let clears = 0;
  let destroyed = false;
  const ink = {
    setDepth: () => ink,
    clear() {
      clears++;
      drawn = [];
      spray = [];
    },
    fillStyle: () => ink,
    fillEllipse(x: number, y: number) {
      spray.push({ x, y });
      return ink;
    },
    lineStyle: () => ink,
    beginPath: () => ink,
    moveTo(x: number, y: number) {
      stroke = [{ x, y }];
      return ink;
    },
    lineTo(x: number, y: number) {
      stroke.push({ x, y });
      return ink;
    },
    strokePath() {
      drawn.push(stroke);
    },
    destroy() {
      destroyed = true;
    },
  };
  const scene = { add: { graphics: () => ink } } as unknown as Phaser.Scene;
  return {
    scene,
    get drawn() {
      return drawn;
    },
    get spray() {
      return spray;
    },
    get clears() {
      return clears;
    },
    get destroyed() {
      return destroyed;
    },
  };
}

test('both waterfall sheets move downward, stay inside the banks and freeze with reduced motion', () => {
  const { grid, elevation } = loadLayout(TERRAIN_PRESETS[1].recipe).terrain;
  const record = inkRecorder();
  const falls = elevation!.blueprint.waterfalls;
  const motion = new AWaterMotion(record.scene, grid!, 0, falls);
  const view = { x: 500, y: -300, w: 800, h: 700 };
  motion.paint(0, view, false);
  const start = record.spray;
  motion.paint(0.1, view, false);
  const next = record.spray;
  const lips = new Set(falls.map(({ upper, lower }) => (cellCenter(upper).y + cellCenter(lower).y) / 2));
  expect(lips.size).toBe(2);
  for (const lip of lips) {
    expect(
      start.some((p) => Math.abs(p.y - lip) < 8 && next.some((q) => q.x === p.x && q.y > p.y && q.y < lip + 18)),
    ).toBe(true);
    expect(next.some((p) => p.y > lip + 21 && p.y < lip + 32)).toBe(true);
  }
  expect([...start, ...next].every(({ x, y }) => grid!.river.contains(x, y))).toBe(true);
  motion.paint(1, view, true);
  const still = record.spray;
  motion.paint(5, view, true);
  expect(record.spray).toBe(still);
  motion.paint(6, { ...view, x: -1000 }, false);
  expect(record.spray).toHaveLength(0);
  motion.destroy();
});

test('water animation advances in water, is bounded, and becomes static when motion is reduced', () => {
  const grid = loadLayout({ seed: '3'.repeat(32), version: 2 }).terrain.grid!;
  const record = inkRecorder();
  const motion = new AWaterMotion(record.scene, grid, -9998.75);
  const view = { x: 220, y: 940, w: 940, h: 650 };
  motion.paint(0, view, false);
  const first = record.drawn;
  motion.paint(1.2, view, false);
  expect(record.drawn.length).toBeGreaterThan(0);
  expect(record.drawn).not.toEqual(first);
  expect(record.drawn.length).toBeLessThanOrEqual(52);
  for (const { x, y } of record.drawn.flat())
    expect(!grid.land.contains(x, y) || grid.river.contains(x, y) || grid.pond.contains(x, y)).toBe(true);
  motion.paint(2.3, view, true);
  const still = record.drawn;
  motion.paint(9.6, view, true);
  expect(record.drawn).toBe(still);
  expect(record.clears).toBe(3);
  motion.destroy();
  expect(record.destroyed).toBe(true);
});
