// Shared adapter over v4 terrain, ordinary collisions and placed routes.
// The optional capability intentionally leaves old islands' movement untouched.
import {
  canPlaceStair,
  type ElevationLookup,
  planElevationMove,
  type StairLookup,
  type Tier,
} from './elevation-traversal';
import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';
import type { Point } from './map';

export interface ElevationGeometry {
  readonly blueprint: {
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

/** Reads only the capability; this adapter also compiles before the v4 generator lands. */
export function elevationOf(terrain: object): ElevationGeometry | undefined {
  return (terrain as { elevation?: ElevationGeometry }).elevation;
}

export function createElevationMovement(elevation: ElevationGeometry, ground: object, clear: Clear) {
  const lookup: ElevationLookup = (id) => {
    const tier = elevation.blueprint.heightAt(id);
    const tile = elevation.blueprint.tileAt(id);
    if (tier === null || !tile) return undefined;
    const center = cellCenter(id);
    return { tier, surface: tile.surface === 'ground' ? 'ground' : 'water', walkable: clear(center.x, center.y) };
  };
  const canStand = ({ x, y }: Point) => elevation.heightAt(x, y) !== null && clear(x, y);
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

  // Base edges include the starter bridge and natural ramps, never a water jump.
  const edge = (from: number, to: number) =>
    from >= 0 &&
    to >= 0 &&
    (from === to ||
      elevation.blueprint.canWalkEdge(from, to) ||
      planElevationMove(from, to, 'walk', lookup, findStair, 0).ok);

  function segment(from: Point, to: Point): boolean {
    if (!canStand(to)) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
    let previous = from;
    let prior = cellAt(previous);
    for (let i = 1; i <= n; i++) {
      const next = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
      if (!canStand(next)) return false;
      const current = cellAt(next);
      if (current !== prior && !edge(prior, current)) {
        // Conservative supercover at exact corners: both adjoining routes must be legal.
        const x = { x: next.x, y: previous.y };
        const y = { x: previous.x, y: next.y };
        const sideX = cellAt(x);
        const sideY = cellAt(y);
        if (
          sideX === prior ||
          sideY === prior ||
          !canStand(x) ||
          !canStand(y) ||
          !edge(prior, sideX) ||
          !edge(prior, sideY) ||
          !edge(sideX, current) ||
          !edge(sideY, current)
        )
          return false;
      }
      previous = next;
      prior = current;
    }
    return true;
  }

  function jumpLanding(from: Point, fromCell: number, toCell: number): Point | undefined {
    const to = cellCenter(toCell);
    if (
      cellAt(from) !== fromCell ||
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
    const distanceToEdge = towardX
      ? CELL_W / 2 - (from.x - anchor.x) * towardX
      : CELL_H / 2 - (from.y - anchor.y) * towardY;
    if (distanceToEdge > 17) return;
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
    for (let i = 1; i < n; i++) {
      const q = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
      // The jump can cross only its exact edge, never a shore, side cell, crop or building.
      const cell = cellAt(q);
      if ((cell !== fromCell && cell !== toCell) || !canStand(q)) return;
    }
    return to;
  }

  return { lookup, findStair, canPlaceConnector, segment, jumpLanding };
}
