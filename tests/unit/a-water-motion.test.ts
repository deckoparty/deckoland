import { expect, test } from 'bun:test';
import type Phaser from 'phaser';
import { AWaterMotion } from '../../src/client/render/a-water-motion';
import { loadLayout } from '../../src/shared/layout';
import type { Point } from '../../src/shared/map';

test('water animation advances in water, is bounded, and becomes static when motion is reduced', () => {
  const grid = loadLayout({ seed: '3'.repeat(32), version: 2 }).terrain.grid!;
  let drawn: Point[][] = [];
  let stroke: Point[] = [];
  let clears = 0;
  let destroyed = false;
  const ink = {
    setDepth: () => ink,
    clear() {
      clears++;
      drawn = [];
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
  const motion = new AWaterMotion(scene, grid, -9998.75);
  const view = { x: 220, y: 940, w: 940, h: 650 };
  motion.paint(0, view, false);
  const first = drawn;
  motion.paint(1.2, view, false);
  expect(drawn.length).toBeGreaterThan(0);
  expect(drawn).not.toEqual(first);
  expect(drawn.length).toBeLessThanOrEqual(52);
  for (const { x, y } of drawn.flat())
    expect(!grid.land.contains(x, y) || grid.river.contains(x, y) || grid.pond.contains(x, y)).toBe(true);
  motion.paint(2.3, view, true);
  const still = drawn;
  motion.paint(9.6, view, true);
  expect(drawn).toBe(still);
  expect(clears).toBe(3);
  motion.destroy();
  expect(destroyed).toBe(true);
});
