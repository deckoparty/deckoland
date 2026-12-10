import { expect, test } from 'bun:test';
import { CAMERA_SEA_MARGIN, VillageCamera } from '../../src/client/render/camera';

const bounds = { x: -1600, y: -500, w: 3200, h: 2000 };
const still = { x: 0, y: 0 };
const room = { x: 130, y: 220 };
const frame = (camera: VillageCamera) => camera.frame(1280, 800, room);

test('coast compresses the pan instead of stopping at the map edge', () => {
  const camera = new VillageCamera(bounds, still);
  const sample = (x: number, y = 500) => {
    camera.step({ x, y }, still, 0, false, true);
    return frame(camera);
  };
  const width = 1280 / frame(camera).scale;
  const step = 80;
  const edge = bounds.x + width / 2;
  const before = sample(edge + 2 * step).cam.x;
  const approach = sample(edge + step).cam.x;
  const crossing = sample(edge).cam.x;
  const beyond = sample(edge - step).cam.x;
  expect(before - approach).toBeCloseTo(step);
  expect(approach - crossing).toBeLessThan(step);
  expect(crossing - beyond).toBeGreaterThan(0);
  expect(crossing - beyond).toBeLessThan(approach - crossing);
  expect(beyond).toBeLessThan(bounds.x);
  expect(sample(-edge + step).cam.x + width).toBeCloseTo(-beyond);

  for (const x of [bounds.x, bounds.x + bounds.w]) {
    for (const y of [bounds.y, bounds.y + bounds.h]) {
      const { cam, scale } = sample(x, y);
      expect(cam.x).toBeGreaterThan(bounds.x - CAMERA_SEA_MARGIN);
      expect(cam.y).toBeGreaterThan(bounds.y - CAMERA_SEA_MARGIN);
      expect(cam.x + 1280 / scale).toBeLessThan(bounds.x + bounds.w + CAMERA_SEA_MARGIN);
      expect(cam.y + 800 / scale).toBeLessThan(bounds.y + bounds.h + CAMERA_SEA_MARGIN);
    }
  }
});

test('lead follows real movement, settles at rest, and is bypassed on a snap', () => {
  const start = { x: 0, y: 500 };
  const player = { ...start };
  const camera = new VillageCamera(bounds, start);
  const dt = 1 / 60;
  const travel = { x: 184 * dt, y: 0 };
  const center = () => frame(camera).cam.x + 640 / frame(camera).scale;
  for (let i = 0; i < 60; i++) {
    player.x += travel.x;
    camera.step(player, travel, dt, false, false);
  }
  expect(center() - player.x).toBeGreaterThan(20);
  expect(center() - player.x).toBeLessThan(52);
  for (let i = 0; i < 120; i++) camera.step(player, still, dt, false, false);
  expect(center()).toBeCloseTo(player.x, 2);
  camera.step(start, travel, dt, false, true);
  expect(center()).toBeCloseTo(start.x);
  expect(camera.focusMix).toBe(0);
});

test('room focus blends in time rather than frames, and resize keeps the current anchor', () => {
  const player = { x: 350, y: 500 };
  const fast = new VillageCamera(bounds, player);
  const slow = new VillageCamera(bounds, player);
  for (let i = 0; i < 12; i++) fast.step(player, still, 1 / 60, true, false);
  for (let i = 0; i < 6; i++) slow.step(player, still, 1 / 30, true, false);
  const mix = fast.focusMix;
  expect(mix).toBeGreaterThan(0);
  expect(mix).toBeLessThan(1);
  expect(mix).toBeCloseTo(slow.focusMix, 10);
  expect(frame(fast).scale).toBeCloseTo(frame(slow).scale, 10);
  const portrait = fast.frame(390, 800, room);
  expect(portrait.cam.x + 195 / portrait.scale).toBeCloseTo(player.x + (room.x - player.x) * mix);
  expect(fast.focusMix).toBe(mix);
  fast.step(player, still, 0, true, true);
  expect(fast.focusMix).toBe(1);
  expect(frame(fast).cam.x + 640 / frame(fast).scale).toBeCloseTo(room.x);
  fast.step(player, still, 0, false, true);
  expect(frame(fast).cam.x + 640 / frame(fast).scale).toBeCloseTo(player.x);
});

test('fishing draws both player and bobber towards a gentle midpoint and gives quiet mode a static camera', () => {
  const decko = { x: 350, y: 500 };
  const bobber = { x: 430, y: 530 };
  const camera = new VillageCamera(bounds, decko);
  const before = camera.frame(390, 844, room);
  for (let i = 0; i < 60; i++) camera.step(decko, still, 1 / 60, false, false, bobber);
  const close = camera.frame(390, 844, room);
  expect(close.scale / before.scale).toBeGreaterThan(1.05);
  expect(close.scale / before.scale).toBeLessThan(1.07);
  for (const x of [decko.x, bobber.x]) expect((x - close.cam.x) * close.scale).toBeWithin(30, 360);
  camera.step(decko, still, 1 / 60, false, true, bobber);
  expect(camera.frame(390, 844, room)).toEqual(before);
});
