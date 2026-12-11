import { expect, test } from 'bun:test';
import { anglingPose } from '../../src/client/render/angling-pose';
import { paintFishing } from '../../src/client/render/fishing-art';
import { CAST_FLIGHT, type Fishing } from '../../src/shared/fishing';

const body = { x: 120, y: 310 };
const born = 1000;
const headings = [
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
];
const lineFor = (heading: { x: number; y: number }): Fishing => ({
  x: body.x + (heading.x * 63) / Math.hypot(heading.x, heading.y),
  y: body.y + (heading.y * 63) / Math.hypot(heading.x, heading.y),
  castAt: born,
  biteAt: born + 2950,
  until: born + 4850,
  species: 'minnow',
});

test('all eight headings plant the grip and cast from it before reaching the selected water', () => {
  for (const heading of headings) {
    const line = lineFor(heading);
    const pose = (q: number) => anglingPose(body, heading, line, undefined, born + q * CAST_FLIGHT, 0, false);
    const windup = pose(0.24);
    const release = pose(0.25);
    const flight = pose(0.59);
    const landing = pose(1);
    expect(windup.grip).toEqual(landing.grip);
    expect(Math.hypot(release.float!.x - windup.float!.x, release.float!.y - windup.float!.y)).toBeLessThan(1);
    expect(flight.flying).toBe(true);
    expect(flight.float!.y).toBeLessThan(line.y);
    expect(landing.float).toEqual({ x: line.x, y: line.y });
    const horizontal = heading.x / Math.hypot(heading.x, heading.y);
    expect(landing.tip.x - landing.grip.x).toBeCloseTo(horizontal * 37 + (1 - Math.abs(horizontal)) * 6.2);
    expect(Math.abs(landing.grip.x - body.x)).toBeLessThan(15);
    expect(landing.grip.y).toBeLessThan(body.y - 10);
  }
  const north = anglingPose(body, headings[0]!, lineFor(headings[0]!), undefined, born + CAST_FLIGHT, 0, false);
  const south = anglingPose(body, headings[4]!, lineFor(headings[4]!), undefined, born + CAST_FLIGHT, 0, false);
  expect(north.tip.x).toBe(south.tip.x);
  expect(north.tip.y).toBeLessThan(south.tip.y - 42);
  expect(south.tip.y).toBeLessThan(south.grip.y - 9);
});

test('quiet mode is steady while the full bite makes the bobber sink', () => {
  const line = lineFor(headings[1]!);
  const early = anglingPose(body, headings[1]!, line, undefined, born + 150, 0.1, true);
  const later = anglingPose(body, headings[1]!, line, undefined, line.biteAt - 400, 8.2, true);
  const bite = anglingPose(body, headings[1]!, line, undefined, line.biteAt, 8.3, true);
  expect(early.grip).toEqual(later.grip);
  expect(early.tip).toEqual(later.tip);
  expect(early.float).toEqual(later.float);
  expect(bite.float!.y).toBeGreaterThan(later.float!.y + 2);
  expect(bite.lean).toBe(0);
});

test('the painted line starts on the tip and terminates exactly at the painted eye', () => {
  const curves: number[][] = [];
  const points: number[][] = [];
  const caseOf =
    (f: () => void, list: number[][]) =>
    (...args: number[]) => {
      list.push(args);
      f();
    };
  const empty = () => {};
  const c = new Proxy(
    {
      quadraticCurveTo: caseOf(empty, curves),
      moveTo: caseOf(empty, points),
      ellipse: empty,
    },
    { get: (target, key) => Reflect.get(target, key) ?? empty },
  ) as unknown as CanvasRenderingContext2D;

  for (const heading of headings) {
    const line = lineFor(heading);
    for (const [now, reel] of [
      [born + 205, undefined],
      [line.biteAt, undefined],
      [line.biteAt + 550, { line, caught: false, at: 2.8 }],
    ] as const) {
      const active = reel ? null : line;
      const pose = anglingPose(body, heading, active, reel, now, 3, false);
      curves.length = points.length = 0;
      paintFishing(c, body, heading, active, reel, now, 3, false);
      expect(curves.at(-1)?.slice(-2)).toEqual([pose.eye!.x, pose.eye!.y]);
      expect(points.at(-2)).toEqual([pose.tip.x, pose.tip.y]);
      expect(points.at(-1)).toEqual([pose.eye!.x, pose.eye!.y]);
    }
  }
});
