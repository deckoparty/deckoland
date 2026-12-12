// Shared adapter over elevated terrain, ordinary collisions and placed routes.
// The optional capability intentionally leaves old islands' movement untouched.
import {
  canPlaceStair,
  type ElevationLookup,
  planElevationMove,
  type StairLookup,
  type Tier,
} from './elevation-traversal';
import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';
import type { GridArc } from './grid-terrain';
import type { Point } from './map';
import type { Terrain } from './terrain';

export interface ElevationGeometry {
  readonly bridge?: { contains(x: number, y: number): boolean };
  readonly cliffs?: readonly GridArc[];
  readonly blueprint: {
    readonly ramps?: readonly { lower: number; upper: number }[];
    heightAt(id: number): Tier | null;
    canWalkEdge(from: number, to: number): boolean;
    tileAt(id: number): { surface: string } | undefined;
  };
  heightAt(x: number, y: number): Tier | null;
}
type Clear = (x: number, y: number) => boolean;
type OutdoorRoute = { id: string; anchor: number; rotation: number };
const ROUTES = new Set(['wood-stairs', 'stone-stairs', 'ramp']);
const DIRECTIONS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

// Tread width across the climb, including the shoulders that guide feet
// toward the actual crossing. Neither the saved footprint nor the edge grows.
export const stairWidth = (horizontal: boolean) => (horizontal ? 56 : 74);

export function elevationOf(terrain: Terrain): ElevationGeometry | undefined {
  return terrain.elevation;
}

export function createElevationMovement(elevation: ElevationGeometry, ground: object, clear: Clear) {
  const lookup: ElevationLookup = (id) => {
    const tier = elevation.blueprint.heightAt(id);
    const tile = elevation.blueprint.tileAt(id);
    if (tier === null || !tile) return undefined;
    const center = cellCenter(id);
    return { tier, surface: tile.surface === 'ground' ? 'ground' : 'water', walkable: clear(center.x, center.y) };
  };
  const levelAt = ({ x, y }: Point) => (clear(x, y) ? elevation.heightAt(x, y) : null);
  const canStand = (p: Point) => levelAt(p) !== null;
  const drySpan = (from: Point, to: Point): boolean => {
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
    for (let i = 0; i <= n; i++) {
      if (!canStand({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n })) return false;
    }
    return true;
  };
  const outdoor = (ground as { outdoor?: Record<string, OutdoorRoute | null> }).outdoor;
  const stairs = new Map<string, NonNullable<ReturnType<StairLookup>>>();
  for (const route of Object.values(outdoor ?? {})) {
    if (!route || !ROUTES.has(route.id) || !Number.isInteger(route.anchor) || !DIRECTIONS[route.rotation]) continue;
    const from = cellCenter(route.anchor);
    const [x, y] = DIRECTIONS[route.rotation]!;
    const to = cellAt({ x: from.x + x * CELL_W, y: from.y + y * CELL_H });
    const steps = canPlaceStair(
      route.anchor,
      to,
      lookup,
      (key) => stairs.get(key),
      () => false,
    );
    if (steps?.low === route.anchor) stairs.set(steps.edge, steps);
  }
  const findStair: StairLookup = (key) => stairs.get(key);
  function canPlaceConnector(low: number, high: number): boolean {
    return (
      !elevation.blueprint.canWalkEdge(low, high) &&
      canPlaceStair(low, high, lookup, findStair, () => false)?.low === low &&
      drySpan(cellCenter(low), cellCenter(high))
    );
  }

  // The deck extends into a partial row of river cells. Only the sampled points on the
  // level deck are connected, not the whole cells (which would open the river below).
  const onDeck = ({ x, y }: Point) => elevation.bridge?.contains(x, y) && elevation.heightAt(x, y) === 0;
  function edge(a: Point, b: Point): boolean {
    const from = cellAt(a);
    const to = cellAt(b);
    if (from < 0 || to < 0) return false;
    return (
      elevation.blueprint.canWalkEdge(from, to) ||
      (onDeck(a) && onDeck(b)) ||
      planElevationMove(from, to, 'walk', lookup, findStair, 0).ok
    );
  }

  // A V5 crossing is allowed only where the segment actually intersects the
  // curve owned by a free or built connector. Never infer it from proximity
  // to a neighbouring stair. V4 keeps the original square-edge supercover.
  let open: GridArc[] | undefined;
  function crossesLink(a: Point, b: Point) {
    open ??= elevation.cliffs!.filter(
      ({ inside, outside }) =>
        elevation.blueprint.canWalkEdge(inside, outside) ||
        (stairs.size > 0 && planElevationMove(inside, outside, 'walk', lookup, findStair, 0).ok),
    );
    // The ray cast and the segment test may round an exactly centred
    // crossing to opposite sides of a spline. Ignore sub-nanopixel error.
    const side = (p: Point, q: Point, r: Point) => {
      const d = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      return Math.abs(d) < 1e-8 ? 0 : d;
    };
    for (const { points } of open) {
      for (let i = 1; i < points.length; i++) {
        const u = points[i - 1]!,
          v = points[i]!;
        if (
          Math.max(a.x, b.x) < Math.min(u.x, v.x) ||
          Math.min(a.x, b.x) > Math.max(u.x, v.x) ||
          Math.max(a.y, b.y) < Math.min(u.y, v.y) ||
          Math.min(a.y, b.y) > Math.max(u.y, v.y)
        )
          continue;
        if (side(u, v, a) * side(u, v, b) <= 0 && side(a, b, u) * side(a, b, v) <= 0) return true;
      }
    }
    return false;
  }
  function segment(from: Point, to: Point): boolean {
    if (!canStand(to)) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
    let previous = from;
    let prior = cellAt(previous);
    let level = elevation.cliffs ? levelAt(previous) : null;
    for (let i = 1; i <= n; i++) {
      const next = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
      const nextLevel = levelAt(next);
      if (nextLevel === null) return false;
      if (elevation.cliffs) {
        if (level !== nextLevel && (level === null || !crossesLink(previous, next))) return false;
        level = nextLevel;
        previous = next;
        continue;
      }
      const current = cellAt(next);
      if (current !== prior) {
        const x = { x: next.x, y: previous.y };
        const y = { x: previous.x, y: next.y };
        if (cellAt(x) === prior || cellAt(y) === prior) {
          if (!edge(previous, next)) return false;
        } else {
          // Conservative supercover at exact corners: both adjoining routes must be legal.
          if (!canStand(x) || !canStand(y)) return false;
          if (!edge(previous, x) || !edge(previous, y) || !edge(x, next) || !edge(y, next)) return false;
        }
      }
      previous = next;
      prior = current;
    }
    return true;
  }

  // Give a directly steered player room for their feet and the exposed earth
  // below the grass lip. Probe the real curve, not water, trees or a free link.
  function bank(p: Point, dx: number, dy: number, lead = 0): number {
    const level = elevation.heightAt(p.x, p.y);
    if (level === null) return 0;
    const reach = (dy < 0 ? 28 : dx ? 23 : 14) + lead;
    let ahead = { x: p.x + dx * reach, y: p.y + dy * reach };
    let tier = elevation.heightAt(ahead.x, ahead.y);
    if (tier === null || tier === level) return 0;
    if (tier < level) {
      ahead = { x: p.x + dx * 11, y: p.y + dy * 11 };
      tier = elevation.heightAt(ahead.x, ahead.y);
      if (tier === null || tier >= level) return 0;
    }
    // At a curved join the probe can already see the next bank while
    // the feet are still a full cell short of its take-off cell.
    if (elevation.cliffs && cellAt(p) !== cellAt(ahead) && elevation.blueprint.heightAt(cellAt(ahead)) === level)
      return 0;
    if (elevation.cliffs ? crossesLink(p, ahead) : edge(p, ahead)) return 0;
    return tier - level;
  }

  function manualStep(a: Point, b: Point): boolean {
    if (!segment(a, b)) return false;
    // Only guard the inward component: allow gliding alongside a bank,
    // backing out of the margin and leaving stairs in either direction.
    return !(b.x !== a.x && bank(a, Math.sign(b.x - a.x), 0)) && !(b.y !== a.y && bank(a, 0, Math.sign(b.y - a.y)));
  }

  // The outer boards are wider than the grid. Steer a straight approach
  // into the opening instead of charging a jump at the side of the steps.
  function stairGuide(p: Point, x: number, y: number): Point | undefined {
    const horizontal = Math.abs(x) > Math.abs(y);
    const along = horizontal ? x : y;
    if (!along || Math.abs(horizontal ? y : x) > Math.abs(along) * 0.5) return;
    const guide = (low: number, high: number) => {
      const a = cellCenter(low);
      const b = cellCenter(high);
      if ((a.y === b.y) !== horizontal) return;
      const ahead = (horizontal ? (a.x + b.x) / 2 - p.x : (a.y + b.y) / 2 - p.y) * Math.sign(along);
      const across = horizontal ? a.y - p.y : a.x - p.x;
      if (ahead < 0 || ahead > 50 || Math.abs(across) > stairWidth(horizontal) / 2) return;
      const steer = Math.max(-1, Math.min(1, across / Math.max(12, ahead)));
      const speed = Math.hypot(x, y) / Math.hypot(1, steer);
      const forward = Math.sign(along) * speed;
      return horizontal ? { x: forward, y: steer * speed } : { x: steer * speed, y: forward };
    };
    for (const { lower, upper } of elevation.blueprint.ramps ?? []) {
      const direction = guide(lower, upper);
      if (direction) return direction;
    }
    for (const { low, high } of stairs.values()) {
      const direction = guide(low, high);
      if (direction) return direction;
    }
  }

  function jumpTarget(p: Point, x: number, y: number, direction: 'up' | 'down'): number | undefined {
    const from = cellAt(p);
    const level = elevation.blueprint.heightAt(from);
    const length = Math.hypot(x, y);
    if (from < 0 || level === null || !length) return;
    const target = direction === 'up' ? level + 1 : level - 1;
    for (const [dx, dy] of DIRECTIONS) {
      // A diagonal may approach either bank; a glancing input should slide.
      if (dx * x + dy * y < length * 0.6) continue;
      const to = cellAt({ x: p.x + dx * CELL_W, y: p.y + dy * CELL_H });
      if (to >= 0 && elevation.blueprint.heightAt(to) === target && jumpLanding(p, from, to)) return to;
    }
  }

  function jumpLanding(from: Point, fromCell: number, toCell: number): Point | undefined {
    const to = cellCenter(toCell);
    if (
      cellAt(from) !== fromCell ||
      (elevation.cliffs && levelAt(from) !== elevation.blueprint.heightAt(fromCell)) ||
      !canStand(from) ||
      !canStand(to) ||
      elevation.blueprint.canWalkEdge(fromCell, toCell)
    )
      return;
    const plan = planElevationMove(fromCell, toCell, 'jump', lookup, findStair, Number.MAX_SAFE_INTEGER);
    if (!plan.ok || plan.kind !== 'jump') return;
    const anchor = cellCenter(fromCell);
    const towardX = Math.sign(to.x - anchor.x);
    const towardY = Math.sign(to.y - anchor.y);
    const uphill = elevation.blueprint.heightAt(toCell)! > elevation.blueprint.heightAt(fromCell)!;
    // Take off just before contact. Descents are deliberate and start at the lip.
    if (uphill) {
      if (bank(from, towardX, towardY, 4) !== 1) return;
    } else {
      const distanceToEdge = towardX
        ? CELL_W / 2 - (from.x - anchor.x) * towardX
        : CELL_H / 2 - (from.y - anchor.y) * towardY;
      if (distanceToEdge > 17) return;
    }
    // Keep the approach line instead of snapping sideways to a grid centre.
    if (towardX) to.y = from.y;
    else to.x = from.x;
    if (levelAt(to) !== elevation.blueprint.heightAt(toCell)) return;
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
    for (let i = 1; i < n; i++) {
      const q = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
      // The jump can cross only its exact edge, never a shore, side cell, crop or building.
      const cell = cellAt(q);
      if ((cell !== fromCell && cell !== toCell) || !canStand(q)) return;
    }
    return to;
  }

  return { lookup, findStair, canPlaceConnector, segment, manualStep, stairGuide, jumpTarget, jumpLanding };
}
