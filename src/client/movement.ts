// Footpoint collision for manual movement and waypoint following. The renderer's pose
// never participates in collision: every substep uses the map's own clearance query.
import type { Point } from '../shared/map';

type IsClear = (x: number, y: number) => boolean;
type Edge = (from: Point, to: Point) => boolean;
const SWEEP_STEP = 1.6;
const CONTACT_RADIUS = 3.5;
const SAMPLE = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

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
  for (let i = 0; i < 5; i++) {
    const m = (lo + hi) / 2;
    if (clear(p.x + x * m, p.y + y * m)) lo = m;
    else hi = m;
  }
  p.x += x * lo;
  p.y += y * lo;
  return lo;
}

/** Unit vector pointing into a solid edge, estimated from the same geometry as collision. */
function contactNormal(p: Point, clear: IsClear): Point | null {
  let x = 0;
  let y = 0;
  for (const d of SAMPLE) {
    if (!clear(p.x + CONTACT_RADIUS * d.x, p.y + CONTACT_RADIUS * d.y)) {
      x += d.x;
      y += d.y;
    }
  }
  const length = Math.hypot(x, y);
  return length < 0.1 ? null : { x: x / length, y: y / length };
}

function glide(p: Point, x: number, y: number, clear: IsClear): void {
  const n = contactNormal(p, clear);
  if (n) {
    const into = Math.max(0, x * n.x + y * n.y);
    const sx = x - into * n.x;
    const sy = y - into * n.y;
    const tangent = Math.hypot(sx, sy);
    // A square hit should stop cleanly, not pick a random side at a symmetric edge.
    if (tangent <= Math.hypot(x, y) * 0.13) return;
    if (clear(p.x + sx, p.y + sy)) {
      p.x += sx;
      p.y += sy;
      return;
    }
    // A sampled normal can read a curved edge as perfectly tangent when the
    // next footstep is still inside the curve. Allow a short outward slant.
    const ox = sx * 0.96 - n.x * tangent * 0.24;
    const oy = sy * 0.96 - n.y * tangent * 0.24;
    const limit = Math.min(1, tangent / Math.hypot(ox, oy));
    const vx = ox * limit;
    const vy = oy * limit;
    if (vx * x + vy * y > 0 && clear(p.x + vx, p.y + vy)) {
      p.x += vx;
      p.y += vy;
      return;
    }
  }
  // Two nearby surfaces can erase a useful sampled normal. Keep the best clear
  // input axis in that case, with deterministic order and no lateral drift.
  const xClear = !!x && clear(p.x + x, p.y);
  const yClear = !!y && clear(p.x, p.y + y);
  if (xClear && (!yClear || Math.abs(x) >= Math.abs(y))) p.x += x;
  else if (yClear) p.y += y;
}

export function moveAgainstObstacles(start: Point, dx: number, dy: number, clear: IsClear, edge?: Edge): Movement {
  const length = Math.hypot(dx, dy);
  if (!length) return { ...start, hit: false };
  const steps = Math.ceil(length / SWEEP_STEP);
  const x = dx / steps;
  const y = dy / steps;
  const p = { ...start };
  let hit = false;
  const canStep: IsClear = edge ? (x, y) => edge(p, { x, y }) : clear;
  for (let i = 0; i < steps; i++) {
    const moved = advance(p, x, y, canStep);
    if (moved === 1) continue;
    hit = true;
    glide(p, x * (1 - moved), y * (1 - moved), canStep);
  }
  return { ...p, hit };
}
