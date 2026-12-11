import { describe, expect, test } from 'bun:test';
import {
  applyElevationMove,
  canPlaceStair,
  type ElevationCell,
  JUMP_HUNGER_COST,
  planElevationMove,
  type Stairway,
} from '../../src/shared/elevation-traversal';
import { CELL_H, CELL_W, cellAt, X0 } from '../../src/shared/grid';

const p = (col: number, row: number) => cellAt({ x: X0 + (col + 0.5) * CELL_W, y: (row + 0.5) * CELL_H });
const flat: ElevationCell = { tier: 0, surface: 'ground', walkable: true };
const cliff: ElevationCell = { ...flat, tier: 1 };
const none = () => undefined;
const clear = () => false;
const a = p(0, 0);
const b = p(1, 0);
const c = p(2, 0);

describe('elevation traversal', () => {
  test('legacy flat neighbors never consume hunger, even at zero and with a jump input', () => {
    for (const mode of ['walk', 'jump'] as const) {
      expect(planElevationMove(a, b, mode, () => flat, none, 0)).toEqual({ ok: true, kind: 'flat', cost: 0, to: b });
    }
  });

  test('only explicit single-tier hops succeed on dry land; diagonal, far and invalid IDs cannot skip edges', () => {
    const cells = new Map([
      [a, flat],
      [b, cliff],
    ]);
    const lookup = (id: number) => cells.get(id);
    expect(planElevationMove(a, b, 'walk', lookup, none, 99)).toEqual({ ok: false, reason: 'need-jump' });
    expect(planElevationMove(a, b, 'jump', lookup, none, 3.9)).toEqual({ ok: false, reason: 'hungry' });
    expect(planElevationMove(a, b, 'jump', lookup, none, 4)).toEqual({ ok: true, kind: 'jump', cost: 4, to: b });
    expect(planElevationMove(b, a, 'jump', lookup, none, 4)).toEqual({ ok: true, kind: 'jump', cost: 4, to: a });
    for (const invalid of [a, c, p(1, 1), -1, 999_999, a + 0.5, Number.NaN]) {
      expect(planElevationMove(a, invalid, 'jump', () => flat, none, 99)).toEqual({ ok: false, reason: 'nonadjacent' });
    }
    for (const landing of [undefined, { ...cliff, surface: 'water' as const }, { ...cliff, walkable: false }]) {
      cells.set(b, landing!);
      expect(planElevationMove(a, b, 'jump', lookup, none, 99)).toEqual({ ok: false, reason: 'blocked' });
    }
    cells.set(b, { ...cliff, tier: 2 });
    expect(planElevationMove(a, b, 'jump', lookup, none, 99)).toEqual({ ok: false, reason: 'too-high' });
  });

  test('stairs use a canonical edge, not ID ordering, and cross without charging at zero hunger', () => {
    for (const [low, high, facing] of [
      [p(-1, 0), p(0, 0), 'east'],
      [p(0, 0), p(0, -1), 'north'],
      [p(0, 0), p(-1, 0), 'west'],
      [p(0, -1), p(0, 0), 'south'],
    ] as const) {
      const lookup = (cell: number) =>
        cell === low ? cliff : cell === high ? { ...flat, tier: 2 as const } : undefined;
      const steps = canPlaceStair(low, high, lookup, none, clear)!;
      expect(steps).toMatchObject({ low, high, facing });
      expect(canPlaceStair(high, low, lookup, none, clear)).toEqual(steps);
      const find = () => steps;
      expect(canPlaceStair(high, low, lookup, find, clear)).toBeUndefined();
      expect(canPlaceStair(high, low, lookup, none, (cell) => cell === low)).toBeUndefined();
      expect(canPlaceStair(high, low, lookup, none, (cell) => cell === high)).toBeUndefined();
      expect(planElevationMove(low, high, 'walk', lookup, find, 0)).toEqual({
        ok: true,
        kind: 'stairs',
        to: high,
        cost: 0,
      });
      expect(planElevationMove(high, low, 'jump', lookup, find, 0)).toEqual({
        ok: true,
        kind: 'stairs',
        to: low,
        cost: 0,
      });
    }
  });

  test('stairs never mask a water, blocked, mismatched, or two-tier landing', () => {
    let landing: ElevationCell = cliff;
    const lookup = (id: number) => (id === b ? landing : flat);
    const steps = canPlaceStair(a, b, lookup, none, clear)!;
    const broken = (changes: Partial<Stairway>) => () => ({ ...steps, ...changes });
    expect(planElevationMove(a, b, 'walk', lookup, broken({ facing: 'west' }), 0)).toEqual({
      ok: false,
      reason: 'need-jump',
    });
    expect(planElevationMove(a, b, 'walk', lookup, broken({ low: b, high: a }), 0)).toEqual({
      ok: false,
      reason: 'need-jump',
    });
    landing = { ...cliff, tier: 2 };
    expect(canPlaceStair(a, b, lookup, none, clear)).toBeUndefined();
    expect(planElevationMove(a, b, 'walk', lookup, () => steps, 0)).toEqual({ ok: false, reason: 'too-high' });
    landing = { ...cliff, surface: 'water' };
    expect(planElevationMove(a, b, 'walk', lookup, () => steps, 0)).toEqual({ ok: false, reason: 'blocked' });
  });

  test('authoritative sequence prevents replay even after coming back, and failed moves never debit hunger', () => {
    const lookup = (id: number) => (id === b ? cliff : flat);
    const initial = { cell: a, lastSequence: 0, hunger: 2 * JUMP_HUNGER_COST };
    const jump = { sequence: 1, from: a, to: b, mode: 'jump' as const };
    const invalid = applyElevationMove(initial, { ...jump, sequence: 2 }, lookup, none);
    expect(invalid.result).toEqual({ ok: false, reason: 'out-of-order' });
    expect(invalid.state).toBe(initial);
    const advance = applyElevationMove(initial, jump, lookup, none);
    expect(advance.state).toEqual({ cell: b, lastSequence: 1, hunger: JUMP_HUNGER_COST });
    const retry = applyElevationMove(advance.state, jump, lookup, none);
    expect(retry.result).toEqual({ ok: false, reason: 'replay' });
    expect(retry.state).toBe(advance.state);
    const stale = applyElevationMove(retry.state, { ...jump, sequence: 2 }, lookup, none);
    expect(stale.result).toEqual({ ok: false, reason: 'stale-origin' });
    expect(stale.state.hunger).toBe(JUMP_HUNGER_COST);
    const returnHome = applyElevationMove(stale.state, { ...jump, sequence: 3, from: b, to: a }, lookup, none);
    expect(returnHome.state).toEqual({ cell: a, lastSequence: 3, hunger: 0 });
    expect(applyElevationMove(returnHome.state, jump, lookup, none).state).toBe(returnHome.state);
    const empty = applyElevationMove(returnHome.state, { ...jump, sequence: 4 }, lookup, none);
    expect(empty.result).toEqual({ ok: false, reason: 'hungry' });
    expect(empty.state).toEqual({ cell: a, lastSequence: 4, hunger: 0 });
  });
});
