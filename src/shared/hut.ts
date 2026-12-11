// The snake hut: a solo-only chase maze behind a door on the west coast.
// Pure rules (maze, movement, snakes, acorns) so the same run can be stepped in tests and drawn by the client.
import type { Point, Rect } from './map';
import { seededRandom } from './map-recipe';

/** Door the Decko walks up to. Checked clear of water, trees and lots on generated islands. */
export const HUT_DOOR = { x: -1420, y: 900 } as const;
/** World box the hut is painted in. */
export const HUT_ART = { x: HUT_DOOR.x - 74, y: HUT_DOOR.y - 122, w: 148, h: 124 } as const;
/** Solid base the Decko walks around; the door point stays just below it. */
export const HUT_FOOTPRINT: Rect = { x: HUT_DOOR.x - 56, y: HUT_DOOR.y - 54, w: 112, h: 42 };

/** Coins for an escape; the main prize is Decko experience (growth.ts `hut`). */
export const HUT_REWARD = 10;
export const MAZE_COLS = 15;
export const MAZE_ROWS = 11;
export const HUT_ACORNS = 3;
/** Cells per second on foot inside the hut. */
export const HUT_PLAYER_SPEED = 4.6;
export const HUT_SNAKE_SPEED = HUT_PLAYER_SPEED * 0.85;
/** Seconds the snakes stay in their dens after the door closes. */
export const HUT_SNAKE_WAIT = 3;
/** Centre distance (in cells) at which a snake catches the Decko. */
export const HUT_CATCH = 0.5;
/** Prowling never ends this close (in path cells) to an acorn, so a snake cannot camp one. */
export const PROWL_ACORN_GAP = 4;
/** Path distance (in cells) within which a snake smells the Decko and gives chase; farther away it prowls. */
export const HUT_SENSE = 5;

const N = 1;
const E = 2;
const S = 4;
const W = 8;
const DIRS = [
  { bit: N, back: S, dc: 0, dr: -1 },
  { bit: E, back: W, dc: 1, dr: 0 },
  { bit: S, back: N, dc: 0, dr: 1 },
  { bit: W, back: E, dc: -1, dr: 0 },
] as const;

export type Dir = { x: number; y: number };
export interface Maze {
  cols: number;
  rows: number;
  /** Open sides per cell: N=1, E=2, S=4, W=8. */
  open: Uint8Array;
}
export interface Mover {
  from: number;
  to: number;
  /** Progress from `from` to `to`, 0..1. */
  t: number;
  face: Dir;
}
export interface Snake extends Mover {
  role: 'chase' | 'ambush';
  /** Cell it prowls toward while it cannot smell the Decko. */
  prowl: number;
  hunting: boolean;
}
export interface HutRun {
  maze: Maze;
  start: number;
  dens: number[];
  acorns: number[];
  player: Mover;
  want: Dir;
  snakes: Snake[];
  time: number;
  status: 'play' | 'caught' | 'escaped';
  /** Seeded state for prowling choices, so a run replays the same way. */
  luck: number;
}

export const cellOf = (maze: Pick<Maze, 'cols'>, c: number, r: number): number => r * maze.cols + c;
export const cellPoint = (maze: Pick<Maze, 'cols'>, i: number): Point => ({
  x: i % maze.cols,
  y: Math.floor(i / maze.cols),
});

function dirBit(d: Dir) {
  return DIRS.find((x) => x.dc === d.x && x.dr === d.y);
}

/** Neighbour through an open side, or -1. */
export function stepCell(maze: Maze, i: number, d: Dir): number {
  const dir = dirBit(d);
  if (!dir || !(maze.open[i]! & dir.bit)) return -1;
  const { x, y } = cellPoint(maze, i);
  return cellOf(maze, x + dir.dc, y + dir.dr);
}

/** A perfect maze carved depth-first, then with extra openings so there is always a way around a snake. */
export function generateMaze(seed: string, cols = MAZE_COLS, rows = MAZE_ROWS): Maze {
  const rng = seededRandom(seed, 'snake-hut-v1');
  const open = new Uint8Array(cols * rows);
  const seen = new Uint8Array(cols * rows);
  const maze = { cols, rows, open };
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows;
  const stack = [cellOf(maze, Math.floor(cols / 2), rows - 1)];
  seen[stack[0]!] = 1;
  while (stack.length) {
    const i = stack[stack.length - 1]!;
    const { x, y } = cellPoint(maze, i);
    const options = DIRS.filter(({ dc, dr }) => inside(x + dc, y + dr) && !seen[cellOf(maze, x + dc, y + dr)]);
    if (!options.length) {
      stack.pop();
      continue;
    }
    const d = options[Math.floor(rng() * options.length)]!;
    const j = cellOf(maze, x + d.dc, y + d.dr);
    open[i]! |= d.bit;
    open[j]! |= d.back;
    seen[j] = 1;
    stack.push(j);
  }
  // Loops: knock through about one in seven remaining inner walls.
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = cellOf(maze, c, r);
      for (const d of [DIRS[1], DIRS[2]]) {
        if (!inside(c + d.dc, r + d.dr) || open[i]! & d.bit || rng() > 0.15) continue;
        open[i]! |= d.bit;
        open[cellOf(maze, c + d.dc, r + d.dr)]! |= d.back;
      }
    }
  return maze;
}

/** Breadth-first distances from one cell (-1 = unreachable). */
export function distances(maze: Maze, from: number, blocked: readonly number[] = []): Int16Array {
  const dist = new Int16Array(maze.cols * maze.rows).fill(-1);
  for (const b of blocked) if (b !== from) dist[b] = -2;
  const queue = [from];
  dist[from] = 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    for (const d of DIRS) {
      const j = stepCell(maze, i, { x: d.dc, y: d.dr });
      if (j >= 0 && dist[j] === -1) {
        dist[j] = dist[i]! + 1;
        queue.push(j);
      }
    }
  }
  return dist;
}

/** First direction on a shortest path from `from` toward `target`, never through a `blocked` cell. */
export function towards(
  maze: Maze,
  from: number,
  target: number,
  avoid?: Dir,
  blocked: readonly number[] = [],
): Dir | null {
  if (from === target) return null;
  const dist = distances(maze, target, blocked);
  let best: Dir | null = null;
  let bestDist = Infinity;
  for (const d of DIRS) {
    const dir = { x: d.dc, y: d.dr };
    const j = stepCell(maze, from, dir);
    if (j < 0 || dist[j]! < 0) continue;
    // Prefer not to turn straight back when another branch is just as short.
    const score = dist[j]! + (avoid && dir.x === -avoid.x && dir.y === -avoid.y ? 0.5 : 0);
    if (score < bestDist) {
      bestDist = score;
      best = dir;
    }
  }
  return best;
}

/** A tall screen gets the same maze stood on end (rows and columns swapped). */
export function createHutRun(seed: string, tall = false): HutRun {
  const maze = tall ? generateMaze(seed, MAZE_ROWS, MAZE_COLS) : generateMaze(seed);
  const start = cellOf(maze, Math.floor(maze.cols / 2), maze.rows - 1);
  const dens = [cellOf(maze, 0, 0), cellOf(maze, maze.cols - 1, 0)];
  const fromStart = distances(maze, start);
  const fromDens = dens.map((d) => distances(maze, d));
  const rng = seededRandom(seed, 'snake-hut-acorns');
  const deadEnd = (i: number) => [1, 2, 4, 8].filter((b) => maze.open[i]! & b).length === 1;
  const candidates = [...fromStart.keys()]
    .filter((i) => fromStart[i]! >= 8 && fromDens.every((d) => d[i]! >= 5))
    .map((i) => ({ i, score: (deadEnd(i) ? 10 : 0) + fromStart[i]! / 4 + rng() * 3 }))
    .sort((a, b) => b.score - a.score);
  const acorns: number[] = [];
  for (const { i } of candidates) {
    if (acorns.length === HUT_ACORNS) break;
    const p = cellPoint(maze, i);
    if (
      acorns.every((j) => {
        const q = cellPoint(maze, j);
        return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) >= 6;
      })
    )
      acorns.push(i);
  }
  const still = (i: number): Mover => ({ from: i, to: i, t: 0, face: { x: 0, y: 1 } });
  return {
    maze,
    start,
    dens,
    acorns,
    player: { ...still(start), face: { x: 0, y: -1 } },
    want: { x: 0, y: 0 },
    snakes: [
      { ...still(dens[0]!), role: 'chase', prowl: dens[0]!, hunting: false },
      { ...still(dens[1]!), role: 'ambush', prowl: dens[1]!, hunting: false },
    ],
    time: 0,
    status: 'play',
    luck: Math.floor(rng() * 2 ** 31) || 1,
  };
}

/** Position in cell units (cell centres are integers). */
export function moverPoint(maze: Maze, m: Mover): Point {
  const a = cellPoint(maze, m.from);
  const b = cellPoint(maze, m.to);
  return { x: a.x + (b.x - a.x) * m.t, y: a.y + (b.y - a.y) * m.t };
}

/** The cell the mover is closest to. */
const nearest = (m: Mover) => (m.t < 0.5 ? m.from : m.to);

/** Moves along open passages; `choose` picks the next direction whenever the mover reaches a cell centre. */
function advance(maze: Maze, m: Mover, distance: number, choose: () => Dir | null, reverse?: Dir): void {
  if (reverse && m.from !== m.to && reverse.x === -m.face.x && reverse.y === -m.face.y) {
    [m.from, m.to] = [m.to, m.from];
    m.t = 1 - m.t;
    m.face = { ...reverse };
  }
  let left = distance;
  for (let guard = 0; left > 0 && guard < 8; guard++) {
    if (m.from === m.to) {
      const d = choose();
      const next = d ? stepCell(maze, m.from, d) : -1;
      if (next < 0) return;
      m.to = next;
      m.t = 0;
      m.face = { ...d! };
    }
    const take = Math.min(left, 1 - m.t);
    m.t += take;
    left -= take;
    if (m.t >= 1 - 1e-9) {
      m.from = m.to;
      m.t = 0;
    }
  }
}

/** Where the ambusher aims: a few cells ahead of the Decko along the way it is facing. */
export function ambushTarget(maze: Maze, player: Mover, ahead = 3): number {
  let i = nearest(player);
  for (let n = 0; n < ahead; n++) {
    const j = stepCell(maze, i, player.face);
    if (j < 0) break;
    i = j;
  }
  return i;
}

/** Where a prowling snake heads next: somewhere in its own half of the hut, away from the acorns. */
export function prowlSpot(run: HutRun, n: number, luck: number): number {
  const { maze } = run;
  const mid = maze.cols / 2;
  const nearAcorn = run.acorns.map((i) => distances(maze, i));
  const spots: number[] = [];
  for (let i = 0; i < maze.cols * maze.rows; i++) {
    const x = i % maze.cols;
    if ((n === 0 ? x >= mid : x < mid) || nearAcorn.some((d) => d[i]! < PROWL_ACORN_GAP)) continue;
    spots.push(i);
  }
  return spots.length ? spots[luck % spots.length]! : (run.dens[n] ?? run.start);
}

/** For the second hunter when it would trail the first: the cell near the Decko farthest from its partner. */
export function flankTarget(maze: Maze, toPlayer: Int16Array, partner: number, fallback: number): number {
  const fromPartner = distances(maze, partner);
  let best = fallback;
  let score = -Infinity;
  for (let i = 0; i < toPlayer.length; i++) {
    const d = toPlayer[i]!;
    if (d < 1 || d > 3) continue;
    const s = fromPartner[i]! * 2 - d;
    if (s > score) {
      score = s;
      best = i;
    }
  }
  return best;
}

/** One simulation step. `dir` is the held direction (axis-aligned, may be zero). */
export function stepHut(run: HutRun, dir: Dir, dt: number): HutRun {
  if (run.status !== 'play') return run;
  run.time += dt;
  const { maze, player } = run;
  // The stronger axis leads; a diagonal stick or two keys also try the other axis at a junction.
  const xFirst = Math.abs(dir.x) >= Math.abs(dir.y);
  const main = xFirst ? { x: Math.sign(dir.x), y: 0 } : { x: 0, y: Math.sign(dir.y) };
  const side = xFirst ? { x: 0, y: Math.sign(dir.y) } : { x: Math.sign(dir.x), y: 0 };
  const held = dir.x || dir.y ? main : null;
  if (held) run.want = held;
  advance(
    maze,
    player,
    held ? HUT_PLAYER_SPEED * dt : 0,
    () => {
      for (const d of [main, side]) if ((d.x || d.y) && stepCell(maze, player.from, d) >= 0) return d;
      return null;
    },
    held ?? undefined,
  );
  const here = moverPoint(maze, player);
  run.acorns = run.acorns.filter((i) => {
    const p = cellPoint(maze, i);
    return Math.hypot(p.x - here.x, p.y - here.y) > 0.35;
  });
  if (!run.acorns.length) {
    const door = cellPoint(maze, run.start);
    if (Math.hypot(door.x - here.x, door.y - here.y) < 0.3) {
      run.status = 'escaped';
      return run;
    }
  }
  if (run.time < HUT_SNAKE_WAIT) return run;
  const toPlayer = distances(maze, nearest(player));
  run.snakes.forEach((snake, n) => {
    const gap = toPlayer[nearest(snake)]!;
    snake.hunting = gap <= HUT_SENSE;
    if (!snake.hunting && snake.from === snake.prowl && snake.from === snake.to) {
      run.luck = (Math.imul(run.luck, 1103515245) + 12345) >>> 0;
      snake.prowl = prowlSpot(run, n, run.luck);
    }
  });
  for (const snake of run.snakes) {
    const gap = toPlayer[nearest(snake)]!;
    const partner = run.snakes.find((s) => s !== snake && s.hunting);
    // Two hunters must not trail each other: the second goes around its partner to close the other side.
    const pincer =
      snake.hunting &&
      snake.role === 'ambush' &&
      partner !== undefined &&
      distances(maze, nearest(partner))[nearest(snake)]! <= 4;
    const blocked = pincer && partner ? [partner.from, partner.to] : [];
    const target = !snake.hunting
      ? snake.prowl
      : snake.role === 'chase' || gap <= 2 || pincer
        ? nearest(player)
        : ambushTarget(maze, player);
    advance(
      maze,
      snake,
      HUT_SNAKE_SPEED * dt,
      () =>
        towards(maze, snake.from, target, snake.face, blocked) ??
        (pincer && partner
          ? towards(maze, snake.from, flankTarget(maze, toPlayer, nearest(partner), target), snake.face)
          : null) ??
        towards(maze, snake.from, nearest(player), snake.face),
    );
    const p = moverPoint(maze, snake);
    if (Math.hypot(p.x - here.x, p.y - here.y) < HUT_CATCH) {
      run.status = 'caught';
      return run;
    }
  }
  return run;
}
