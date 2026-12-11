import { describe, expect, test } from 'bun:test';
import {
  CLIMB_COURSE,
  CLIMB_ROUTE,
  type ClimbInput,
  type ClimbRun,
  createClimbRun,
  placeClimber,
  stepClimb,
} from '../../src/shared/climb';

const FRAME = 1 / 60;
const idle: ClimbInput = { x: 0, y: 0, jump: false };

function hold(run: ClimbRun, input: ClimbInput, seconds: number): void {
  for (let t = 0; t < seconds; t += FRAME) stepClimb(run, input, FRAME);
}

/** Lets the run fall until it stands somewhere (or gives up). */
function settle(run: ClimbRun): void {
  for (let i = 0; i < 400 && run.ground < 0 && run.vine < 0; i++) stepClimb(run, idle, FRAME);
}

/**
 * Tries simple human inputs from a ledge: start from a spot, walk toward the target, jump once with
 * the direction held, and hold up when the target is a vine. True when the climber ends on the target.
 */
function reach(from: number, target: { ledge: number } | { vine: number }, withUp = false): boolean {
  const start = CLIMB_COURSE.ledges[from]!;
  const goalX =
    'ledge' in target
      ? CLIMB_COURSE.ledges[target.ledge]!.x + CLIMB_COURSE.ledges[target.ledge]!.w / 2
      : CLIMB_COURSE.vines[target.vine]!.x;
  const spots = Array.from({ length: 9 }, (_, i) => start.x + 0.35 + ((start.w - 0.7) * i) / 8);
  for (const x of spots)
    for (const run_up of [0, 0.08, 0.16, 0.3])
      for (const steer of [1, 0.6, 0]) {
        const run = createClimbRun();
        placeClimber(run, from, x);
        const dir = Math.sign(goalX - x) || 1;
        const up = 'vine' in target ? 1 : 0;
        hold(run, { x: dir, y: 0, jump: false }, run_up);
        if (run.ground !== from) continue;
        // Jump with the jump key, or with a tap of up (which also reaches for a vine on the way).
        const press = withUp ? { x: dir, y: 1, jump: false } : { x: dir, y: up, jump: true };
        stepClimb(run, press, FRAME);
        hold(run, withUp ? { x: dir, y: up, jump: false } : press, 0.25);
        for (let i = 0; i < 150 && run.ground < 0 && run.vine < 0; i++) {
          const left = goalX - run.x;
          stepClimb(run, { x: Math.abs(left) > 0.15 ? Math.sign(left) * steer || 0 : 0, y: up, jump: false }, FRAME);
        }
        if ('ledge' in target ? run.ground === target.ledge : run.vine === target.vine) return true;
      }
  return false;
}

/** From a vine: climb to its top, or leap off toward the target. */
function fromVine(vine: number, target: { ledge: number } | { vine: number }): boolean {
  const v = CLIMB_COURSE.vines[vine]!;
  if ('ledge' in target && Math.abs(CLIMB_COURSE.ledges[target.ledge]!.y - v.to) < 0.01) {
    const run = createClimbRun();
    run.x = v.x;
    run.y = v.from + 0.1;
    run.vine = vine;
    run.ground = -1;
    hold(run, { x: 0, y: 1, jump: false }, 3);
    return run.ground === target.ledge;
  }
  const goalX =
    'ledge' in target
      ? CLIMB_COURSE.ledges[target.ledge]!.x + CLIMB_COURSE.ledges[target.ledge]!.w / 2
      : CLIMB_COURSE.vines[target.vine]!.x;
  for (let y = v.to; y >= v.from; y -= 0.25) {
    const run = createClimbRun();
    run.x = v.x;
    run.y = y;
    run.vine = vine;
    run.ground = -1;
    const dir = Math.sign(goalX - v.x);
    const up = 'vine' in target ? 1 : 0;
    stepClimb(run, { x: dir, y: up, jump: true }, FRAME);
    for (let i = 0; i < 150 && run.ground < 0 && (run.vine < 0 || run.vine === vine); i++)
      stepClimb(run, { x: Math.abs(goalX - run.x) > 0.15 ? dir : 0, y: up, jump: true }, FRAME);
    if ('ledge' in target ? run.ground === target.ledge : run.vine === target.vine) return true;
  }
  return false;
}

describe('acorn tree climb', () => {
  test('a new run stands on the ground at the bottom', () => {
    const run = createClimbRun();
    hold(run, idle, 0.5);
    expect(run).toMatchObject({ y: 0, ground: 0, status: 'play', rest: 0 });
  });

  test('every step of the route can be made with one jump or a climb', () => {
    const failed: string[] = [];
    for (let i = 1; i < CLIMB_ROUTE.length; i++) {
      const a = CLIMB_ROUTE[i - 1]!;
      const b = CLIMB_ROUTE[i]!;
      const ok = 'ledge' in a ? reach(a.ledge, b) : fromVine(a.vine, b);
      if (!ok) failed.push(`${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
    }
    expect(failed).toEqual([]);
  });

  test('every jump on the route also works with the up key instead of the jump key', () => {
    const failed: string[] = [];
    for (let i = 1; i < CLIMB_ROUTE.length; i++) {
      const a = CLIMB_ROUTE[i - 1]!;
      const b = CLIMB_ROUTE[i]!;
      if ('ledge' in a && !reach(a.ledge, b, true)) failed.push(`${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
    }
    expect(failed).toEqual([]);
  });

  test('up jumps away from vines, grabs a vine it touches, and holding it does not bounce', () => {
    const run = createClimbRun();
    stepClimb(run, { x: 0, y: 1, jump: false }, FRAME);
    hold(run, { x: 0, y: 1, jump: false }, 0.15);
    expect(run.vy).toBeGreaterThan(0);
    hold(run, { x: 0, y: 1, jump: false }, 1.2);
    // Still holding up after landing: one press is one jump.
    expect(run).toMatchObject({ ground: 0, y: 0 });

    const v = CLIMB_COURSE.vines[0]!;
    const below = CLIMB_COURSE.ledges.findIndex((l) => Math.abs(l.y - v.from) < 0.01 && l.x <= v.x && l.x + l.w >= v.x);
    const climber = createClimbRun();
    placeClimber(climber, below, v.x);
    stepClimb(climber, { x: 0, y: 1, jump: false }, FRAME);
    expect(climber.vine).toBe(0);
    expect(climber.vy).toBe(0);
    hold(climber, { x: 0, y: 1, jump: false }, 0.3);
    expect(climber.vine).toBe(0);
    // Letting go and pressing up again on the vine keeps climbing; it never jumps off.
    hold(climber, idle, 0.1);
    hold(climber, { x: 0, y: 1, jump: false }, 0.2);
    expect(climber.vine).toBe(0);
  });

  test('the reach check rejects jumps that are too high or too far', () => {
    // Ground to the third shelf, and a shelf straight to the rest above it, are out of reach.
    expect(reach(0, { ledge: 3 })).toBe(false);
    expect(reach(1, { ledge: 4 })).toBe(false);
    expect(reach(0, { vine: 1 })).toBe(false);
  });

  test('the next ledges cannot be skipped by a single jump from far below', () => {
    // A ledge more than one jump above every lower ledge it is not routed from would be unreachable;
    // the reverse matters too: nothing two stretches up can be reached from the ground.
    const run = createClimbRun();
    placeClimber(run, 0, 7);
    stepClimb(run, { x: 0, y: 0, jump: true }, FRAME);
    hold(run, idle, 1.5);
    expect(run.best).toBeLessThan(CLIMB_COURSE.rests[0]!);
  });

  test('falling drops to the ledge below, and a rest branch catches everything above it', () => {
    const route = CLIMB_ROUTE.filter((s) => 'ledge' in s).map((s) => (s as { ledge: number }).ledge);
    const restIndex = CLIMB_COURSE.ledges.findIndex((l) => l.rest && l.y === CLIMB_COURSE.rests[0]);
    const high = route.find((i) => CLIMB_COURSE.ledges[i]!.y > CLIMB_COURSE.rests[0]! + 8)!;
    const run = createClimbRun();
    const ledge = CLIMB_COURSE.ledges[high]!;
    placeClimber(run, high, ledge.x + 0.4);
    // Walk off the edge away from the trunk middle.
    const dir = ledge.x < 7 ? -1 : 1;
    placeClimber(run, high, dir < 0 ? ledge.x + 0.4 : ledge.x + ledge.w - 0.4);
    hold(run, { x: dir, y: 0, jump: false }, 0.3);
    settle(run);
    expect(run.ground).toBeGreaterThanOrEqual(0);
    expect(CLIMB_COURSE.ledges[run.ground]!.y).toBeLessThan(ledge.y);
    expect(CLIMB_COURSE.ledges[run.ground]!.y).toBeGreaterThanOrEqual(CLIMB_COURSE.rests[0]!);
    expect(run.landed).toBeLessThan(1);
    expect(restIndex).toBeGreaterThan(0);
  });

  test('vines are climbed with up and left with a sideways jump', () => {
    const run = createClimbRun();
    const v = CLIMB_COURSE.vines[0]!;
    const below = CLIMB_COURSE.ledges.findIndex((l) => Math.abs(l.y - v.from) < 0.01 && l.x <= v.x && l.x + l.w >= v.x);
    placeClimber(run, below, v.x);
    hold(run, { x: 0, y: 1, jump: false }, 0.4);
    expect(run.vine).toBe(0);
    expect(run.y).toBeGreaterThan(v.from + 0.5);
    const y = run.y;
    hold(run, idle, 0.5);
    expect(run.y).toBe(y);
    stepClimb(run, { x: -1, y: 0, jump: true }, FRAME);
    hold(run, { x: -1, y: 0, jump: true }, 0.1);
    expect(run.vine).toBe(-1);
    expect(run.vx).toBeLessThan(0);
  });

  test('standing on the crown finishes the climb and the rests are recorded', () => {
    const run = createClimbRun();
    const crown = CLIMB_COURSE.ledges.length - 1;
    placeClimber(run, crown - 1);
    run.rest = 0;
    expect(reach(crown - 1, { ledge: crown })).toBe(true);
    const top = createClimbRun();
    top.y = CLIMB_COURSE.top + 1;
    top.x = CLIMB_COURSE.goal.x;
    top.ground = -1;
    top.fell = top.y;
    settle(top);
    expect(top.status).toBe('done');
    const r = createClimbRun();
    expect(CLIMB_COURSE.rests).toHaveLength(1);
    const restLedge = CLIMB_COURSE.ledges.findIndex((l) => l.rest && l.y === CLIMB_COURSE.rests[0]);
    r.y = CLIMB_COURSE.rests[0]! + 1;
    r.ground = -1;
    r.x = 7;
    settle(r);
    expect(r.ground).toBe(restLedge);
    expect(r.rest).toBe(1);
  });

  test('the result does not depend on the frame rate', () => {
    const a = createClimbRun();
    const b = createClimbRun();
    const plan: ClimbInput[] = [
      { x: 1, y: 0, jump: false },
      { x: 1, y: 0, jump: true },
      { x: 1, y: 0, jump: true },
      { x: 0, y: 0, jump: false },
    ];
    for (const input of plan) {
      for (let i = 0; i < 30; i++) stepClimb(a, input, 1 / 60);
      for (let i = 0; i < 72; i++) stepClimb(b, input, 1 / 144);
    }
    expect(Math.abs(a.x - b.x)).toBeLessThan(0.05);
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.05);
  });
});
