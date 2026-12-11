import { CELL_H, CELL_W, COLS, cellAt, cellCenter, NORTH_ROWS, SOUTH_ROWS, WEST_COLS, X0 } from '../../shared/grid';
import { gridShape } from '../../shared/grid-terrain';
import type { Point } from '../../shared/map';
import type { TerrainBlueprint } from '../../shared/terrain-blueprint';

export type TerraceTier = 0 | 1 | 2;
export type TerraceSide = 'north' | 'west' | 'east' | 'south';

export interface TerraceFace {
  cell: number;
  neighbor: number;
  side: TerraceSide;
  level: TerraceTier;
  drop: 1 | 2;
  a: Point;
  b: Point;
}

export interface TerraceArt {
  layers: readonly { level: 1 | 2; rings: readonly (readonly Point[])[] }[];
  faces: readonly TerraceFace[];
}

export interface TerraceInk {
  top1: string;
  top2: string;
  lip: string;
  soil: string;
  soilDark: string;
  shade: string;
}
const DAY_INK: TerraceInk = {
  top1: '#8da65759',
  top2: '#d6df9b73',
  lip: '#dde6b4',
  soil: '#b7996f',
  soilDark: '#887357',
  shade: '#526949',
};
const SNOW_INK: TerraceInk = {
  top1: '#9aafbb42',
  top2: '#f0f5ed73',
  lip: '#ecf2e6',
  soil: '#a29a86',
  soilDark: '#7b7b73',
  shade: '#778b8a',
};

/** Logical feet and cliff lips share the same grid; the band is painted on the lower ground. */
export function makeTerraceArt(
  heightAt: (cell: number) => TerraceTier | null,
  crossesForFree: (a: number, b: number) => boolean = () => false,
): TerraceArt {
  const height = new Map<number, TerraceTier>();
  const faces: TerraceFace[] = [];
  const over = (x: number, y: number) => height.get(cellAt({ x, y })) ?? null;
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    for (let col = -WEST_COLS; col < COLS; col++) {
      const cell = cellAt({ x: X0 + (col + 0.5) * CELL_W, y: (row + 0.5) * CELL_H });
      const level = heightAt(cell);
      if (level !== null) height.set(cell, level);
    }
  }
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    for (let col = -WEST_COLS; col < COLS; col++) {
      const x = X0 + col * CELL_W;
      const y = row * CELL_H;
      const center = { x: x + CELL_W / 2, y: y + CELL_H / 2 };
      const cell = cellAt(center);
      const level = height.get(cell) ?? 0;
      if (!level) continue;
      const edges = [
        ['north', 0, -CELL_H, { x, y }, { x: x + CELL_W, y }],
        ['west', -CELL_W, 0, { x, y }, { x, y: y + CELL_H }],
        ['east', CELL_W, 0, { x: x + CELL_W, y }, { x: x + CELL_W, y: y + CELL_H }],
        ['south', 0, CELL_H, { x, y: y + CELL_H }, { x: x + CELL_W, y: y + CELL_H }],
      ] as const;
      for (const [side, dx, dy, a, b] of edges) {
        const neighbor = cellAt({ x: center.x + dx, y: center.y + dy });
        const lower = height.get(neighbor);
        // A coastline is already drawn by the water painter. Only dry clifftops are added here.
        if (lower === undefined || lower >= level || crossesForFree(cell, neighbor)) continue;
        faces.push({ cell, neighbor, side, level, drop: level - lower === 2 ? 2 : 1, a, b });
      }
    }
  }
  return {
    layers: ([1, 2] as const).map((level) => ({
      level,
      rings: gridShape((x, y) => (over(x, y) ?? 0) >= level).rings,
    })),
    faces,
  };
}

function line(c: CanvasRenderingContext2D, a: Point, b: Point) {
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.stroke();
}

/** Paint after soil/water and before paths/props. Build the cached art only when the terrain or connectors change. */
export function paintTerraces(c: CanvasRenderingContext2D, art: TerraceArt, winter = false): void {
  const colors = winter ? SNOW_INK : DAY_INK;
  if (!art.layers.some(({ rings }) => rings.length)) return;
  c.save();
  for (const { level, rings } of art.layers) {
    c.beginPath();
    for (const ring of rings) {
      const first = ring[0];
      if (!first) continue;
      c.moveTo(first.x, first.y);
      for (const p of ring.slice(1)) c.lineTo(p.x, p.y);
      c.closePath();
    }
    c.fillStyle = level === 1 ? colors.top1 : colors.top2;
    c.fill('evenodd');
  }
  c.lineCap = 'round';
  for (const { a, b, side, drop, cell } of art.faces) {
    const sideSign = side === 'west' ? -1 : side === 'east' ? 1 : 0;
    const d = side === 'south' ? 7 * drop : 2.5 * drop;
    if (side === 'south') {
      const shadow = c.createLinearGradient(0, a.y + d, 0, a.y + d + 8);
      shadow.addColorStop(0, `${colors.shade}45`);
      shadow.addColorStop(1, `${colors.shade}00`);
      c.fillStyle = shadow;
      c.fillRect(a.x, a.y + d, b.x - a.x, 8);
    }
    c.lineWidth = side === 'north' ? 3 : 2;
    if (side !== 'north') {
      const dx = sideSign * 3 * drop;
      const lowA = { x: a.x + dx, y: a.y + d };
      const lowB = { x: b.x + dx, y: b.y + d };
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(lowB.x, lowB.y);
      c.lineTo(lowA.x, lowA.y);
      c.closePath();
      c.fillStyle = side === 'east' ? colors.soilDark : colors.soil;
      c.fill();
      c.strokeStyle = colors.soilDark;
      line(c, lowA, lowB);
      if (side === 'south') {
        // Short, sparse seams keep a long ledge from looking like graph paper.
        c.lineWidth = 1;
        const shift = 11 + ((cell * 13) % 18);
        const sx = a.x + shift;
        line(c, { x: sx, y: a.y + 2 }, { x: sx - 1.5, y: a.y + d - 1 });
      }
    }
    c.strokeStyle = side === 'north' ? colors.shade : colors.lip;
    line(c, a, b);
  }
  c.restore();
}

/** Use the actual crossing edges; no decals or structures are added to the save. */
export function paintTerraceLinks(
  c: CanvasRenderingContext2D,
  links: TerrainBlueprint['ramps'],
  kind: 'ramp' | 'waterfall',
  winter: boolean,
): void {
  for (const { lower, upper } of links) {
    const a = cellCenter(lower);
    const b = cellCenter(upper);
    const horizontal = a.y === b.y;
    c.save();
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
    c.rotate(Math.atan2(a.y - b.y, a.x - b.x));
    const width = (horizontal ? CELL_H : CELL_W) * (kind === 'ramp' ? 0.57 : 0.96);
    const grade = c.createLinearGradient(-12, 0, 17, 0);
    grade.addColorStop(0, 'transparent');
    grade.addColorStop(0.46, kind === 'waterfall' ? '#c8e8e3e0' : winter ? '#bbc5b785' : '#cdd498bc');
    grade.addColorStop(1, 'transparent');
    c.fillStyle = grade;
    c.fillRect(-12, -width / 2, 29, width);
    if (kind === 'waterfall') {
      c.lineCap = 'round';
      c.strokeStyle = '#e4f3eabf';
      c.lineWidth = 1.5;
      line(c, { x: -1, y: -width * 0.45 }, { x: -1, y: width * 0.45 });
      c.strokeStyle = '#d1efe397';
      for (let y = -width * 0.34; y < width * 0.4; y += 7) line(c, { x: 2, y }, { x: 10 + (y % 5), y });
    }
    c.restore();
  }
}
