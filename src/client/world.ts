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

/** Find a connected grid route, then remove waypoints only where a direct walk is legal. */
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
  // Search outwards from the requested point. Testing reachability in
  // row order can trace thousands of long segments before finding the cell
  // right under the player's feet. Keep the old row-major tie break.
  const closest = (g: Point): number => {
    const col = Math.min(nx - 1, Math.max(0, Math.floor((g.x - X_MIN) / GRID)));
    const row = Math.min(ny - 1, Math.max(0, Math.floor((g.y - Y_MIN) / GRID)));
    let best = -1;
    let limit = Infinity;
    const consider = (x: number, y: number) => {
      if (!inside(x, y)) return;
      const i = x + y * nx;
      const q = cell(i);
      const d = distance(g, q);
      if (d > limit || (d === limit && i >= best) || !canVisit(i)) return;
      if (edge && g === origin && !edge(g, q)) return;
      best = i;
      limit = d;
    };
    consider(col, row);
    for (let r = 1; r < Math.max(nx, ny) && limit >= (r - 0.5) * GRID; r++) {
      for (let offset = -r; offset <= r; offset++) {
        consider(col + offset, row - r);
        consider(col + offset, row + r);
        if (Math.abs(offset) < r) {
          consider(col - r, row + offset);
          consider(col + r, row + offset);
        }
      }
    }
    return best;
  };

  const start = closest(origin);
  const end = closest(goal);
  if (start < 0 || end < 0) return [];

  const prev = new Int32Array(n).fill(-1);
  // On flat islands keep the original FIFO traversal and unit step costs.
  // Elevation checks are more expensive. A* orders the same eight neighbours
  // by the minimum remaining travel cost (10 axial, 14 diagonal). Integer
  // priorities only grow, so a bucket queue suffices. Never skip edge tests.
  const cost = new Int32Array(n).fill(-1);
  const layers: number[][] = [];
  const remaining = (i: number) => {
    if (!edge) return 0;
    const x = Math.abs((i % nx) - (end % nx));
    const y = Math.abs(Math.floor(i / nx) - Math.floor(end / nx));
    return Math.max(x, y) * 10 + Math.min(x, y) * 4;
  };
  const push = (i: number, via: number, d: number) => {
    prev[i] = via;
    cost[i] = d;
    const priority = d + remaining(i);
    layers[priority] ??= [];
    layers[priority].push(i);
  };
  push(start, start, 0);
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
  search: for (let f = remaining(start); f < layers.length; f++) {
    const layer = layers[f];
    if (!layer) continue;
    // Moving toward the goal can append to this very layer.
    for (const u of layer) {
      if (cost[u]! + remaining(u) !== f) continue; // a shorter route superseded this entry
      if (u === end) break search;
      const x = u % nx,
        y = Math.floor(u / nx);
      for (const [dx, dy] of dirs) {
        if (!inside(x + dx, y + dy)) continue;
        const v = u + dx + dy * nx;
        const diagonal = dx !== 0 && dy !== 0;
        const d = cost[u]! + (edge ? (diagonal ? 14 : 10) : 1);
        if ((cost[v]! >= 0 && cost[v]! <= d) || !canVisit(v)) continue;
        if (diagonal && (!canVisit(u + dx) || !canVisit(u + dy * nx))) continue;
        if (edge && !edge(cell(u), cell(v))) continue;
        push(v, u, d);
      }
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
