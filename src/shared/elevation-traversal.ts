// Logical grid traversal only. Rendering heights and continuous movement remain caller-owned.
import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';

export type Tier = 0 | 1 | 2;
export type StairFacing = 'north' | 'east' | 'south' | 'west';
export type ElevationCell = Readonly<{ tier: Tier; surface: 'ground' | 'water'; walkable: boolean }>;
export type ElevationLookup = (id: number) => ElevationCell | undefined;
export type ElevationEdge = `${number}:${number}`;

export interface Stairway {
  readonly edge: ElevationEdge;
  readonly low: number;
  readonly high: number;
  /** The cardinal direction from the lower landing to the higher landing. */
  readonly facing: StairFacing;
}
export type StairLookup = (edge: ElevationEdge) => Stairway | undefined;

/** The hunger field measures fullness; this cost is debited exactly once on a successful hop. */
export const JUMP_HUNGER_COST = 4;

function canonicalCell(id: number): boolean {
  return Number.isSafeInteger(id) && id >= 0 && cellAt(cellCenter(id)) === id;
}

function facingBetween(from: number, to: number): StairFacing | undefined {
  if (!canonicalCell(from) || !canonicalCell(to)) return;
  // Garden IDs have discontinuities on the western and northern extensions.
  // World geometry, not arithmetic on IDs, is authoritative for adjacency.
  const a = cellCenter(from);
  const b = cellCenter(to);
  if (a.x === b.x && a.y - b.y === CELL_H) return 'north';
  if (a.y === b.y && b.x - a.x === CELL_W) return 'east';
  if (a.x === b.x && b.y - a.y === CELL_H) return 'south';
  if (a.y === b.y && a.x - b.x === CELL_W) return 'west';
}

function dry(cell: ElevationCell | undefined): cell is ElevationCell {
  return cell?.surface === 'ground' && cell.walkable && (cell.tier === 0 || cell.tier === 1 || cell.tier === 2);
}

function edgeKey(a: number, b: number): ElevationEdge {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/** Sample physical landing collision through lookup; stale stairs never override today's terrain. */
function resolveStair(from: number, to: number, lookup: ElevationLookup): Stairway | undefined {
  if (!facingBetween(from, to)) return;
  const a = lookup(from);
  const b = lookup(to);
  if (!dry(a) || !dry(b) || Math.abs(a.tier - b.tier) !== 1) return;
  const [low, high] = a.tier < b.tier ? [from, to] : [to, from];
  return { edge: edgeKey(from, to), low, high, facing: facingBetween(low, high)! };
}

/** Caller must separately verify inventory, permissions and actual stair footprint conflicts. */
export function canPlaceStair(
  from: number,
  to: number,
  lookup: ElevationLookup,
  findStair: StairLookup,
  occupied: (cell: number) => boolean,
): Stairway | undefined {
  const stair = resolveStair(from, to, lookup);
  if (!stair || findStair(stair.edge) || occupied(stair.low) || occupied(stair.high)) return;
  return stair;
}

export type MoveFailure = 'nonadjacent' | 'blocked' | 'too-high' | 'need-jump' | 'hungry';
export type ElevationPlan =
  | { readonly ok: false; readonly reason: MoveFailure }
  | { readonly ok: true; readonly kind: 'flat' | 'stairs' | 'jump'; readonly cost: number; readonly to: number };

export function planElevationMove(
  from: number,
  to: number,
  mode: 'walk' | 'jump',
  lookup: ElevationLookup,
  findStair: StairLookup,
  hunger: number,
): ElevationPlan {
  if (!facingBetween(from, to)) return { ok: false, reason: 'nonadjacent' };
  const a = lookup(from);
  const b = lookup(to);
  if (!dry(a) || !dry(b)) return { ok: false, reason: 'blocked' };
  const difference = Math.abs(a.tier - b.tier);
  if (difference === 0) return { ok: true, kind: 'flat', cost: 0, to };
  if (difference !== 1) return { ok: false, reason: 'too-high' };
  const stair = resolveStair(from, to, lookup)!;
  const built = findStair(stair.edge);
  if (
    built &&
    built.edge === stair.edge &&
    built.low === stair.low &&
    built.high === stair.high &&
    built.facing === stair.facing
  )
    return { ok: true, kind: 'stairs', cost: 0, to };
  if (mode !== 'jump') return { ok: false, reason: 'need-jump' };
  if (!Number.isFinite(hunger) || hunger < JUMP_HUNGER_COST) return { ok: false, reason: 'hungry' };
  return { ok: true, kind: 'jump', cost: JUMP_HUNGER_COST, to };
}

/** Only the owner of player state supplies this data, never the move packet. */
export interface ElevationMoveState {
  readonly cell: number;
  readonly hunger: number;
  readonly lastSequence: number;
}
export interface ElevationMoveIntent {
  readonly sequence: number;
  readonly from: number;
  readonly to: number;
  readonly mode: 'walk' | 'jump';
}
export type MoveResult =
  | { readonly ok: false; readonly reason: 'replay' | 'out-of-order' | 'stale-origin' | MoveFailure }
  | Extract<ElevationPlan, { ok: true }>;

export function applyElevationMove(
  state: ElevationMoveState,
  intent: ElevationMoveIntent,
  lookup: ElevationLookup,
  findStair: StairLookup,
): { readonly state: ElevationMoveState; readonly result: MoveResult } {
  if (!Number.isSafeInteger(intent.sequence) || intent.sequence < 1) {
    return { state, result: { ok: false, reason: 'out-of-order' } };
  }
  if (intent.sequence <= state.lastSequence) return { state, result: { ok: false, reason: 'replay' } };
  if (intent.sequence !== state.lastSequence + 1) return { state, result: { ok: false, reason: 'out-of-order' } };
  const evaluated = { ...state, lastSequence: intent.sequence };
  if (intent.from !== state.cell) return { state: evaluated, result: { ok: false, reason: 'stale-origin' } };
  const plan = planElevationMove(state.cell, intent.to, intent.mode, lookup, findStair, state.hunger);
  if (!plan.ok) return { state: evaluated, result: plan };
  return { state: { ...evaluated, cell: plan.to, hunger: state.hunger - plan.cost }, result: plan };
}
