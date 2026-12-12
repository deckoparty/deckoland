// Footpoint collision for manual movement and waypoint following. The renderer's pose
// never participates in collision: every substep uses the map's own clearance query.
import { MAX_MOVE_TURNS } from '../shared/content';
import type { Point } from '../shared/map';

type IsClear = (x: number, y: number) => boolean;
type Edge = (from: Point, to: Point) => boolean;
const SWEEP_STEP = 1.6;

export interface Movement {
  x: number;
  y: number;
  hit: boolean;
}

/** Locates the last traversable point in one short step. */
function advance(p: Point, x: number, y: number, clear: IsClear): number {
  if (clear(p.x + x, p.y + y)) {
    p.x += x;
    p.y += y;
    return 1;
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 9; i++) {
    const m = (lo + hi) / 2;
    if (clear(p.x + x * m, p.y + y * m)) lo = m;
    else hi = m;
  }
  p.x += x * lo;
  p.y += y * lo;
  return lo;
}

// Find the closest clear heading on each side of the intended step. A fixed
// ring of blocked samples quantizes the normal and can swallow small stick
// inputs, especially at corners where a second wall biases the estimate.
function glide(p: Point, x: number, y: number, clear: IsClear): void {
  // Test the actual scaled step: on a round root a longer probe can
  // appear clear even though the shorter stride still cuts into the root.
  function step(angle: number) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const speed = Math.min(1, c * 1.4);
    return { x: p.x + (x * c - y * s) * speed, y: p.y + (y * c + x * s) * speed };
  }
  function turn(side: number): number {
    const free = (angle: number) => {
      const q = step(angle * side);
      return clear(q.x, q.y);
    };
    for (let i = 1; i <= 6; i++) {
      let hi = (i * Math.PI) / 12;
      if (!free(hi)) continue;
      let lo = ((i - 1) * Math.PI) / 12;
      for (let j = 0; j < 7; j++) {
        const mid = (lo + hi) / 2;
        if (free(mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    return Infinity;
  }
  const right = turn(1);
  const left = turn(-1);
  // No forward exit, or a square hit with no preferred side.
  if (right === left) return;
  const q = step(right < left ? right : -left);
  p.x = q.x;
  p.y = q.y;
}

/** Keep the last actual footfall before each rejected shortcut. The first
 * sample is the position already sent, not the start of this render frame. */
export function movementTurns(trail: readonly Point[], to: Point, segment: Edge): Point[] | undefined {
  let from = trail[0];
  if (!from || trail.length < 2 || segment(from, to)) return;
  const via: Point[] = [];
  for (let i = 1; i < trail.length; i++) {
    if (segment(from, trail[i + 1] ?? to)) continue;
    if (via.length === MAX_MOVE_TURNS) return;
    from = trail[i]!;
    via.push(from);
  }
  return via;
}

/** Rounding a flush contact to the nearest wire coordinate can put it just
 * inside a root or the inclusive edge of a placed object. */
export function movementPoint(p: Point, clear: IsClear): Point {
  const x = Math.round(p.x * 10);
  const y = Math.round(p.y * 10);
  const point = { x: x / 10, y: y / 10 };
  if (clear(point.x, point.y)) return point;
  const otherX = (x + Math.sign(p.x - point.x)) / 10;
  const otherY = (y + Math.sign(p.y - point.y)) / 10;
  if (clear(otherX, point.y)) return { x: otherX, y: point.y };
  if (clear(point.x, otherY)) return { x: point.x, y: otherY };
  return clear(otherX, otherY) ? { x: otherX, y: otherY } : point;
}

export function moveAgainstObstacles(
  start: Point,
  dx: number,
  dy: number,
  clear: IsClear,
  edge?: Edge,
  trail?: Point[],
): Movement {
  const length = Math.hypot(dx, dy);
  if (!length) return { ...start, hit: false };
  const steps = Math.ceil(length / SWEEP_STEP);
  const x = dx / steps;
  const y = dy / steps;
  const p = { ...start };
  let hit = false;
  const canStep: IsClear = edge ? (x, y) => edge(p, { x, y }) : clear;
  for (let i = 0; i < steps; i++) {
    // A single frame can already straddle both sides of a sharp corner.
    if (trail) {
      const last = trail.at(-1);
      if (!last || last.x !== p.x || last.y !== p.y) trail.push({ x: p.x, y: p.y });
    }
    const moved = advance(p, x, y, canStep);
    if (moved === 1) continue;
    hit = true;
    glide(p, x * (1 - moved), y * (1 - moved), canStep);
  }
  return { ...p, hit };
}
