import { CELL_H, CELL_W, COLS, cellAt, NORTH_ROWS, SOUTH_ROWS, WEST_COLS, X0 } from './grid';
import { HARBOR, onIsland } from './island';
import type { Point } from './map';
import { villageMap } from './village';

export interface GridShape {
  rings: readonly (readonly Point[])[];
  contains(x: number, y: number): boolean;
}

export interface GridTerrain {
  land: GridShape;
  garden: GridShape;
  beach: GridShape;
  clearings?: GridShape;
  river: GridShape;
  pond: GridShape;
}

type Edge = { x: number; y: number; dir: number; used: boolean };
const VECTORS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
export type GridArc = { inside: number; outside: number; points: readonly Point[] };
type ShapeOptions = { smooth?: boolean; arc?: (part: GridArc) => void };

// A closed cubic spline over the contour, not a rounded rectangle per cell.
// Smooth the control polygon first so diagonal runs have one continuous
// tangent. Each span still belongs to exactly one adjacent pair of cells.
function curvedRing(chain: Edge[], arc?: ShapeOptions['arc']): Point[] {
  const n = chain.length;
  const control = chain.map((p, i) => {
    const before = chain[(i + n - 1) % n]!,
      after = chain[(i + 1) % n]!;
    const blend = (a: number, b: number, c: number) => (a + 5 * b + c) / 7;
    return { x: X0 + CELL_W * blend(before.x, p.x, after.x), y: CELL_H * blend(before.y, p.y, after.y) };
  });
  const ring: Point[] = [];
  const steps = 7;
  for (let i = 0; i < n; i++) {
    const a = control[(i + n - 1) % n]!,
      b = control[i]!,
      c = control[(i + 1) % n]!,
      d = control[(i + 2) % n]!;
    for (let j = 0; j < steps; j++) {
      const t = j / steps,
        s = 1 - t;
      const at = (a: number, b: number, c: number, d: number) =>
        (s ** 3 * a + (4 - 6 * t * t + 3 * t ** 3) * b + (4 - 6 * s * s + 3 * s ** 3) * c + t ** 3 * d) / 6;
      ring.push({ x: at(a.x, b.x, c.x, d.x), y: at(a.y, b.y, c.y, d.y) });
    }
  }
  if (arc)
    for (const [i, e] of chain.entries()) {
      const [dx, dy] = VECTORS[e.dir]!;
      const cell = (side: number) =>
        cellAt({ x: X0 + (e.x + (dx - dy * side) / 2) * CELL_W, y: (e.y + (dy + dx * side) / 2) * CELL_H });
      const points = ring.slice(i * steps, (i + 1) * steps);
      points.push(ring[((i + 1) * steps) % ring.length]!);
      arc({ inside: cell(1), outside: cell(-1), points });
    }
  return ring;
}

const stride = (COLS + WEST_COLS + 2) * 4;
// Broad phase for repeated foot probes during pathfinding. Index the
// whole segment (including long straight spans on older islands), not
// just its vertices. The actual hit still uses the terrain's point test.
export function nearContours(lines: readonly (readonly Point[])[], padding: number) {
  const cells = new Set<number>();
  const bucket = (v: number) => Math.floor(v / CELL_H);
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const a = line[i]!;
      const b = line[(i + 1) % line.length]!;
      for (let row = bucket(Math.min(a.y, b.y) - padding); row <= bucket(Math.max(a.y, b.y) + padding); row++) {
        for (let col = bucket(Math.min(a.x, b.x) - padding); col <= bucket(Math.max(a.x, b.x) + padding); col++)
          cells.add(row * stride + col);
      }
    }
  }
  return (x: number, y: number) => cells.has(bucket(y) * stride + bucket(x));
}

// Grid vertices trace the land/water border; the same rounded contour is
// rasterized by Phaser and bucketed for point tests in client and Worker.
export function gridShape(sample: (x: number, y: number) => boolean, options: ShapeOptions = {}): GridShape {
  const cells = new Set<number>();
  const cellKey = (col: number, row: number) => row * stride + col;
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++)
    for (let col = -WEST_COLS; col < COLS; col++)
      if (sample(X0 + (col + 0.5) * CELL_W, (row + 0.5) * CELL_H)) cells.add(cellKey(col, row));
  const edges = new Map<number, Edge>();
  const edgeKey = (x: number, y: number, dir: number) => 4 * cellKey(x, y) + dir;
  const add = (x: number, y: number, dir: number) => edges.set(edgeKey(x, y, dir), { x, y, dir, used: false });
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    for (let col = -WEST_COLS; col < COLS; col++) {
      if (!cells.has(cellKey(col, row))) continue;
      if (!cells.has(cellKey(col, row - 1))) add(col, row, 0);
      if (!cells.has(cellKey(col + 1, row))) add(col + 1, row, 1);
      if (!cells.has(cellKey(col, row + 1))) add(col + 1, row + 1, 2);
      if (!cells.has(cellKey(col - 1, row))) add(col, row + 1, 3);
    }
  }
  const rings: Point[][] = [];
  for (const start of edges.values()) {
    if (start.used) continue;
    const chain: Edge[] = [];
    let edge: Edge = start;
    do {
      edge.used = true;
      chain.push(edge);
      const [dx, dy] = VECTORS[edge.dir]!;
      const candidates = [1, 0, 3, 2].map((turn) =>
        edges.get(edgeKey(edge.x + dx, edge.y + dy, (edge.dir + turn) % 4)),
      );
      const next = candidates.find((candidate) => candidate && (!candidate.used || candidate === start));
      if (!next) throw new Error('Open grid terrain contour');
      edge = next;
    } while (edge !== start);
    if (options.smooth) {
      rings.push(curvedRing(chain, options.arc));
      continue;
    }
    const ring: Point[] = [];
    const radius = 16;
    for (const [i, point] of chain.entries()) {
      const previous = chain[(i + chain.length - 1) % chain.length]!;
      if (previous.dir === point.dir) continue;
      const x = X0 + point.x * CELL_W;
      const y = point.y * CELL_H;
      const [dxA, dyA] = VECTORS[previous.dir]!;
      const [dxB, dyB] = VECTORS[point.dir]!;
      for (let step = 0; step <= 4; step++) {
        const t = step / 4;
        ring.push({
          x: x + radius * (dxB * t * t - dxA * (1 - t) ** 2),
          y: y + radius * (dyB * t * t - dyA * (1 - t) ** 2),
        });
      }
    }
    rings.push(ring);
  }
  const band = options.smooth ? 6 : CELL_H;
  const rows = new Map<number, [Point, Point][]>();
  for (const ring of rings) {
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      if (a.y === b.y) continue;
      for (let row = Math.floor(Math.min(a.y, b.y) / band); row <= Math.floor(Math.max(a.y, b.y) / band); row++) {
        const bucket = rows.get(row) ?? [];
        bucket.push([a, b]);
        rows.set(row, bucket);
      }
    }
  }
  rings.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  return {
    rings,
    contains(x, y) {
      let inside = false;
      for (const [a, b] of rows.get(Math.floor(y / band)) ?? [])
        if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) inside = !inside;
      return inside;
    },
  };
}

function area(ring: readonly Point[]): number {
  return ring.reduce((total, p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return total + p.x * q.y - q.x * p.y;
  }, 0);
}

export function createGridTerrain(
  shore: readonly Point[],
  gardenShore: readonly Point[],
  lake: Point & { rx: number; ry: number },
  bank: (y: number) => [number, number],
): GridTerrain {
  const { bridge } = villageMap;
  const riverRows = new Map<number, number>();
  const channelWidth = 4 * CELL_W;
  const bridgeCol = Math.round((bridge.x + (bridge.w + 8 - channelWidth) / 2 - X0) / CELL_W);
  let column: number | undefined;
  let changed = -Infinity;
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    const y = (row + 0.5) * CELL_H;
    const center = [-2, -1, 0, 1, 2].reduce((total, offset) => {
      const [left, right] = bank(y + offset * CELL_H);
      return total + (left + right) / 10;
    }, 0);
    const goal = (center - channelWidth / 2 - X0) / CELL_W;
    const atBridge = y >= bridge.y - 2 * CELL_H && y <= bridge.y + bridge.h + 2 * CELL_H;
    if (atBridge) {
      column = bridgeCol;
      changed = row;
    } else if (column === undefined) column = Math.round(goal);
    else if (Math.abs(goal - column) >= 0.66 && row - changed > 2) {
      // Keep both banks in lockstep: no single-row bays or width spikes.
      column += Math.sign(goal - column);
      changed = row;
    }
    riverRows.set(row, X0 + column * CELL_W);
  }
  const land = gridShape(
    (x, y) => onIsland(x, y, shore) || (Math.abs(x - HARBOR.x) < CELL_W / 2 && Math.abs(y - HARBOR.y) < CELL_H / 2),
  );
  // This is a surface map, not a change to the outline, walkability or saved
  // cell IDs. Broader coves open toward the south and around the west pier.
  const cove = (value: number, center: number, extent: number) => {
    const t = Math.max(0, 1 - Math.abs(value - center) / extent);
    return t * t * (3 - 2 * t);
  };
  const south = new Map<number, number>();
  const west = new Map<number, number>();
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    const y = (row + 0.5) * CELL_H;
    for (let col = -WEST_COLS; col < COLS; col++) {
      const x = X0 + (col + 0.5) * CELL_W;
      if (!land.contains(x, y)) continue;
      south.set(col, row);
      if (!west.has(row)) west.set(row, col);
    }
  }

  return {
    land,
    garden: gridShape((x, y) => onIsland(x, y, gardenShore)),
    beach: gridShape((x, y) => {
      if (!land.contains(x, y)) return false;
      const row = Math.floor(y / CELL_H);
      const col = Math.floor((x - X0) / CELL_W);
      const southDepth = Math.round(6.5 * cove(x, 475, 1100) + 2.8 * cove(x, 1150, 540));
      const westDepth = x < -1250 ? Math.round(4.5 * cove(y, HARBOR.y, 530)) : 0;
      return row > south.get(col)! - southDepth || col < west.get(row)! + westDepth;
    }),
    river: gridShape((x, y) => {
      const left = riverRows.get(Math.floor(y / CELL_H))!;
      return x > left && x < left + channelWidth;
    }),
    pond: gridShape((x, y) => Math.hypot((x - lake.x) / lake.rx, (y - lake.y) / lake.ry) < 1),
  };
}
