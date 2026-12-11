// Walking rules for the village: what is solid, and how to walk around it.
// Pure functions over the compiled Tiled map, so they run in tests without a renderer.
import { type Point, villageMap } from '../shared/village';
import { clear } from '../shared/walkable';

export { clear, isWater, riverBounds } from '../shared/walkable';

/** Pathfinding grid cell size in world pixels. */
export const GRID = 12;
const X_MIN = villageMap.bounds.x;
const WIDTH = villageMap.width;
const Y_MIN = villageMap.bounds.y;
const HEIGHT = villageMap.bounds.h;

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** True when the straight segment between two points stays on walkable ground. */
export function visibleLine(a: Point, b: Point, walkable = clear): boolean {
  const n = Math.max(1, Math.ceil(distance(a, b) / 4));
  for (let i = 1; i <= n; i++) if (!walkable(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false;
  return true;
}

/** Grid BFS from the nearest walkable cell to `origin`, then a line-of-sight smoothing pass. */
export function plan(
  origin: Point,
  goal: Point,
  walkable = clear,
  edge?: (from: Point, to: Point) => boolean,
): Point[] {
  // Preserve the same straight path the smoother would select, without a full-world search.
  if (edge?.(origin, goal)) return [goal];
  const lineClear = (from: Point, to: Point) => (edge ? edge(from, to) : visibleLine(from, to, walkable));
  const nx = Math.floor((WIDTH - X_MIN) / GRID);
  const ny = Math.floor(HEIGHT / GRID);
  const n = nx * ny;
  const cell = (i: number): Point => ({
    x: X_MIN + ((i % nx) + 0.5) * GRID,
    y: Y_MIN + (Math.floor(i / nx) + 0.5) * GRID,
  });
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < nx && y < ny;
  const walkableCells = new Uint8Array(n);
  const canVisit = (i: number): boolean => {
    const cached = walkableCells[i];
    if (cached) return cached === 1;
    const q = cell(i);
    const pass = walkable(q.x, q.y);
    walkableCells[i] = pass ? 1 : 2;
    return pass;
  };
  const closest = (g: Point): number => {
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      const q = cell(i);
      const l = distance(g, q);
      if (l < bestDistance && canVisit(i) && (!edge || g !== origin || edge(g, q))) {
        best = i;
        bestDistance = l;
      }
    }
    return best;
  };

  const start = closest(origin);
  const end = closest(goal);
  if (start < 0 || end < 0) return [];

  const prev = new Int32Array(n).fill(-1);
  const queue = [start];
  prev[start] = start;
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  for (let k = 0; k < queue.length && prev[end]! < 0; k++) {
    const u = queue[k]!;
    const x = u % nx;
    const y = Math.floor(u / nx);
    for (const [dx, dy] of dirs) {
      if (!inside(x + dx, y + dy)) continue;
      const v = u + dx + dy * nx;
      const q = cell(v);
      if (prev[v]! >= 0 || !canVisit(v) || (edge && !edge(cell(u), q))) continue;
      // Diagonal steps may not cut a corner between two blocked cells.
      if (dx !== 0 && dy !== 0) {
        if (!canVisit(u + dx) || !canVisit(u + dy * nx)) continue;
      }
      prev[v] = u;
      queue.push(v);
    }
  }
  if (prev[end]! < 0) return [];

  const line: Point[] = [];
  for (let i = end; i !== start; i = prev[i]!) line.push(cell(i));
  line.reverse();
  line.unshift(cell(start));
  if (walkable(goal.x, goal.y) && lineClear(line.at(-1)!, goal)) line.push(goal);

  const smooth: Point[] = [];
  let cursor = origin;
  for (let i = 0; i < line.length; ) {
    let j = line.length - 1;
    while (j > i && !lineClear(cursor, line[j]!)) j--;
    const next = line[j]!;
    smooth.push(next);
    cursor = next;
    i = j + 1;
  }
  return smooth;
}
