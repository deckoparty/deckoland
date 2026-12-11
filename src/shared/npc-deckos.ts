// The four friends from the title screen, living in the solo village: each has a home of
// its own, wanders around it, and goes in and out of the door whenever it likes.
import type { Point } from './map';

export interface NpcSpec {
  id: string;
  name: string;
  /** Silhouette (see SPRITES) and dye. */
  kind: string;
  color: string;
  /** Village home slot the friend lives in. Slot 0 is always the player's. */
  slot: number;
}

export const NPC_DECKOS: readonly NpcSpec[] = [
  { id: 'npc-pink', name: '핑키', kind: 'red', color: '#f08aa5', slot: 1 },
  { id: 'npc-yellow', name: '노랑이', kind: 'yellow', color: '#e9ad52', slot: 2 },
  { id: 'npc-blue', name: '파랑이', kind: 'blue', color: '#557cca', slot: 3 },
  { id: 'npc-green', name: '초록이', kind: 'green', color: '#8fa65b', slot: 4 },
];

export const NPC_HOME_SLOTS: readonly number[] = NPC_DECKOS.map((npc) => npc.slot);

export type NpcMode = 'idle' | 'walk' | 'enter' | 'inside' | 'exit';

export interface NpcState {
  spec: NpcSpec;
  /** Where the friend stands to use its door. */
  stand: Point;
  x: number;
  y: number;
  mode: NpcMode;
  /** Seconds left in idle / inside. */
  timer: number;
  target: Point | null;
  /** Hidden while inside the house. */
  visible: boolean;
}

export interface NpcWorld {
  clear(x: number, y: number): boolean;
  random(): number;
}

const SPEED = 34;
const WANDER = 230;
const CHECK_STEP = 8;

const between = (w: NpcWorld, lo: number, hi: number) => lo + w.random() * (hi - lo);

export function createNpc(spec: NpcSpec, stand: Point, w: NpcWorld): NpcState {
  return {
    spec,
    stand,
    x: stand.x,
    y: stand.y,
    // Some start at home with the door closed, the rest are already out and about.
    mode: w.random() < 0.4 ? 'inside' : 'idle',
    timer: between(w, 1, 8),
    target: null,
    visible: false,
  };
}

/** A straight walk is allowed only if every few pixels along it are free ground. */
function lineClear(w: NpcWorld, a: Point, b: Point): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(length / CHECK_STEP));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!w.clear(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
  }
  return true;
}

function pickTarget(n: NpcState, w: NpcWorld): Point | null {
  for (let tries = 0; tries < 12; tries++) {
    const angle = w.random() * Math.PI * 2;
    const distance = between(w, 50, WANDER);
    const p = { x: n.x + Math.cos(angle) * distance, y: n.y + Math.sin(angle) * distance * 0.7 };
    // Stay in the neighbourhood of home.
    if (Math.hypot(p.x - n.stand.x, p.y - n.stand.y) > WANDER) continue;
    if (lineClear(w, { x: n.x, y: n.y }, p)) return p;
  }
  return null;
}

/** Walk toward the target; returns false once there (or blocked). */
function approach(n: NpcState, to: Point, dt: number, w: NpcWorld, step: Point): boolean {
  const dx = to.x - n.x;
  const dy = to.y - n.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1.5) return false;
  const move = Math.min(distance, SPEED * dt);
  const x = n.x + (dx / distance) * move;
  const y = n.y + (dy / distance) * move;
  if (!w.clear(x, y)) return false;
  step.x = x - n.x;
  step.y = y - n.y;
  n.x = x;
  n.y = y;
  return move < distance;
}

/** Advance one friend; returns how far it moved this frame (for the walking animation). */
export function stepNpc(n: NpcState, dt: number, w: NpcWorld): Point {
  const step = { x: 0, y: 0 };
  switch (n.mode) {
    case 'inside':
      n.visible = false;
      n.timer -= dt;
      if (n.timer <= 0) {
        n.x = n.stand.x;
        n.y = n.stand.y;
        n.visible = true;
        n.mode = 'exit';
        n.timer = between(w, 0.6, 1.6);
      }
      break;
    case 'exit':
      n.visible = true;
      n.timer -= dt;
      if (n.timer <= 0) {
        n.mode = 'idle';
        n.timer = between(w, 0.5, 3);
      }
      break;
    case 'idle':
      n.visible = true;
      n.timer -= dt;
      if (n.timer > 0) break;
      if (w.random() < 0.3 && lineClear(w, { x: n.x, y: n.y }, n.stand)) {
        n.target = n.stand;
        n.mode = 'enter';
        break;
      }
      n.target = pickTarget(n, w);
      if (n.target) n.mode = 'walk';
      else n.timer = between(w, 1, 3);
      break;
    case 'walk':
      n.visible = true;
      if (!n.target || !approach(n, n.target, dt, w, step)) {
        n.target = null;
        n.mode = 'idle';
        n.timer = between(w, 1, 6);
      }
      break;
    case 'enter': {
      n.visible = true;
      const to = n.stand;
      // If the way home is blocked, give up and stroll again instead of freezing.
      if (!approach(n, to, dt, w, step)) {
        const home = Math.hypot(to.x - n.x, to.y - n.y) < 3;
        n.target = null;
        if (home) {
          n.visible = false;
          n.mode = 'inside';
          // Stay in for a while, or only pop in and out.
          n.timer = w.random() < 0.3 ? between(w, 1.5, 4) : between(w, 8, 30);
        } else {
          n.mode = 'idle';
          n.timer = between(w, 1, 3);
        }
      }
      break;
    }
  }
  return step;
}
