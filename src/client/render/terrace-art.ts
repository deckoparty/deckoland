import { stairWidth } from '../../shared/elevation-movement';
import { CELL_W, cellAt, cellCenter } from '../../shared/grid';
import { type GridArc, gridShape } from '../../shared/grid-terrain';
import type { Point } from '../../shared/map';
import type { TerrainBlueprint } from '../../shared/terrain-blueprint';
import { dab } from './meadow';

export type TerraceTier = 0 | 1 | 2;
export type TerraceSide = 'north' | 'east' | 'south' | 'west';
export interface TerraceFace {
  cell: number;
  neighbor: number;
  side: TerraceSide;
  drop: 1 | 2;
  points: readonly Point[];
}
export interface TerraceArt {
  layers: readonly { level: 1 | 2; rings: readonly (readonly Point[])[] }[];
  faces: readonly TerraceFace[];
}

// V5 reuses the very arcs that the server checks. Old islands keep their
// walk masks: round the visible joins only, without moving a single cell.
export function makeTerraceArt(
  heightAt: (id: number) => TerraceTier | null,
  crossesForFree: (a: number, b: number) => boolean = () => false,
  cliffs?: readonly GridArc[],
): TerraceArt {
  const faces: TerraceFace[] = [];
  const add = ({ inside: cell, outside: neighbor, points }: GridArc) => {
    const upper = heightAt(cell),
      lower = heightAt(neighbor);
    if (!upper || lower === null || lower >= upper || crossesForFree(cell, neighbor)) return;
    const a = cellCenter(cell),
      b = cellCenter(neighbor);
    const side = a.y > b.y ? 'north' : a.y < b.y ? 'south' : a.x > b.x ? 'west' : 'east';
    faces.push({ cell, neighbor, side, drop: upper - lower === 2 ? 2 : 1, points });
  };
  if (cliffs) {
    for (const cliff of cliffs) add(cliff);
    return { layers: [], faces };
  }
  const layers = ([1, 2] as const).map((level) => {
    const { rings } = gridShape((x, y) => (heightAt(cellAt({ x, y })) ?? 0) >= level, {
      smooth: true,
      arc(part) {
        if (heightAt(part.inside) === level) add(part);
      },
    });
    return { level, rings };
  });
  return { layers, faces };
}

// The meadow is one unbroken painting. Only the cut through its root mat,
// the exposed earth and the shadow below it reveal a change in height.
export function paintTerraces(c: CanvasRenderingContext2D, art: TerraceArt, winter = false): void {
  c.save();
  c.lineCap = c.lineJoin = 'round';
  // Average tangents on both sides of a join so neither the turf nor the
  // foot of a bank has a seam at a cell boundary.
  const normals = new Map<Point, Point>();
  for (const { points } of art.faces) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      for (const p of [a, b]) {
        const n = normals.get(p) ?? { x: 0, y: 0 };
        n.x += b.y - a.y;
        n.y += a.x - b.x;
        normals.set(p, n);
      }
    }
  }
  const banks = art.faces.map(({ points, drop }) =>
    points.map((p) => {
      const n = normals.get(p)!;
      const length = Math.hypot(n.x, n.y) || 1;
      const x = n.x / length,
        y = n.y / length;
      const front = Math.max(0, y);
      const wave = Math.sin(p.x * 0.065 + p.y * 0.033) + 0.6 * Math.sin(p.y * 0.08 - p.x * 0.12);
      // Fronts expose a tall wall, back edges just a line of shaded grass.
      const dx = x * (7 + wave) * drop,
        dy = (y * 6 + front * (16 + wave * 1.8)) * drop;
      const offset = (t: number) => ({ x: p.x + dx * t, y: p.y + dy * t });
      return { p, x, y, front, wave, offset };
    }),
  );
  function band(from: number, to: number, ink: string) {
    c.beginPath();
    for (const bank of banks) {
      for (const [i, v] of bank.entries()) {
        const p = v.offset(from);
        if (i === 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      }
      for (let i = bank.length - 1; i >= 0; i--) {
        const q = bank[i]!.offset(to);
        c.lineTo(q.x, q.y);
      }
      c.closePath();
    }
    c.fillStyle = ink;
    c.fill();
  }
  band(0.5, 1.23, winter ? '#748e9624' : '#52633520');
  band(0.5, 1.01, winter ? '#63778638' : '#52633538');
  band(-0.31, 0.78, winter ? '#847d6e' : '#916745');
  band(-0.22, 0.64, winter ? '#b7a995' : '#cd945e');
  band(0.18, 0.51, winter ? '#ab9e89' : '#d8a571');
  for (const bank of banks) {
    for (const [i, v] of bank.entries()) {
      if (!i || v.front < 0.4) continue;
      const p = v.offset(0.16);
      const r = 2 + v.wave;
      dab(c, p.x, p.y, r * 1.6, 1.1, winter ? '#efebe440' : '#ffe3aa55', -0.5 * v.x);
      // Weathered pockets and staggered clay facets rather than panel lines.
      const seed = Math.sin(p.x * 7.21 + p.y * 41.13);
      if (seed > 0.69) {
        const lo = v.offset(0.59);
        dab(c, lo.x, lo.y - 1, r + 1, 1.55, '#71472c55', -0.35 * v.x);
        dab(c, lo.x + 2, lo.y - 4, 1.6, 1, '#fcdfb895');
      }
      if (seed < -0.86) {
        const base = v.offset(0.92);
        dab(c, base.x, base.y, 5, 1.8, '#3c563735');
        dab(c, base.x, base.y - 1.6, 3.4, 2.1, winter ? '#d9e3dc' : '#839452');
        dab(c, base.x + 4, base.y - 1.1, 2, 1.35, winter ? '#eff4ed' : '#a8b766');
      }
    }
  }
  band(-0.35, -0.03, winter ? '#8f9f9d' : '#637b45');
  band(-0.44, -0.17, winter ? '#f0f4ed' : '#9db961');
  for (const bank of banks) {
    for (const [i, v] of bank.entries()) {
      if (!i) continue;
      const p = v.offset(-0.2);
      const r = 3 + v.wave;
      const angle = Math.atan2(-v.x, v.y);
      dab(c, p.x, p.y, r * 1.35, r, winter ? '#eef3ea' : '#9db961', angle);
      if (v.front > 0.2) dab(c, p.x - 1, p.y - 1.5, r, 0.95, winter ? '#ffffff' : '#d5df91', angle);
      if (!winter && Math.cos(p.x * 3 + p.y * 7) > 0.88) {
        dab(c, p.x + 1, p.y + 2, 1.8, 3.6, '#708943', 0.4);
        dab(c, p.x - 1, p.y, 1.55, 3.3, '#98b54f', -0.4);
      }
    }
  }
  c.restore();
}

function falls(c: CanvasRenderingContext2D, links: TerrainBlueprint['waterfalls']) {
  // Each ledge is a single sheet of water, clipped by the actual channel.
  const rows = new Map<number, number[]>();
  for (const { upper, lower } of links) {
    const a = cellCenter(upper),
      b = cellCenter(lower);
    const y = (a.y + b.y) / 2;
    const xs = rows.get(y) ?? [];
    xs.push(a.x, b.x);
    rows.set(y, xs);
  }
  for (const [y, xs] of rows) {
    const left = Math.min(...xs) - CELL_W,
      right = Math.max(...xs) + CELL_W;
    const wash = c.createLinearGradient(0, y - 12, 0, y + 32);
    for (const [at, ink] of [
      [0, '#d9ffff00'],
      [0.18, '#d1f5e7'],
      [0.48, '#68b4bb'],
      [0.76, '#a0dcdc'],
      [1, '#78c6c000'],
    ] as const)
      wash.addColorStop(at, ink);
    c.fillStyle = wash;
    c.fillRect(left, y - 12, right - left, 44);
    for (let x = left; x < right; x += 5.7) {
      const t = Math.sin(x * 3.25);
      dab(c, x, y + 8 + t * 2, 1.8, 10 + t * 3.4, '#f4ffff8f', -0.04);
      dab(c, x, y - 4 + t, 5, 1.85, '#e7ffffba');
      dab(c, x, y + 21 + 2 * t, 7 + t, 3.8 + t, '#ebffffc4');
      if (t > 0.4) dab(c, x + 3, y + 27 + 3 * t, 2.2, 1.3, '#eeffffc9');
    }
  }
}

/** Use the actual crossing edges; no decals or structures are added to the save. */
export function paintTerraceLinks(
  c: CanvasRenderingContext2D,
  links: TerrainBlueprint['ramps'],
  kind: 'ramp' | 'waterfall',
  winter: boolean,
): void {
  if (kind === 'waterfall') {
    falls(c, links);
    return;
  }
  for (const { lower, upper } of links) {
    const a = cellCenter(lower),
      b = cellCenter(upper);
    c.save();
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
    c.rotate(Math.atan2(a.y - b.y, a.x - b.x));
    const half = stairWidth(a.y === b.y) / 2;
    dab(c, 7, 0, 33, half + 5, '#534a3030');
    for (let i = 0; i < 5; i++) {
      const x = i * 10 - 19;
      const span = half + Math.sin(i * 5 + lower);
      c.fillStyle = winter ? '#818782' : '#996e4d';
      c.beginPath();
      c.roundRect(x, -span, 13, span * 2, 4);
      c.fill();
      c.fillStyle = winter ? '#deded0' : i % 2 ? '#dbaf79' : '#e2ba84';
      c.beginPath();
      c.roundRect(x - 2, -span, 10, span * 2, 3);
      c.fill();
      c.fillStyle = winter ? '#ffffff' : '#ffe0ab';
      c.fillRect(x - 1, -span + 3, 1.5, span * 2 - 6);
      for (const side of [-1, 1]) dab(c, x + 3, side * (span - 5), 1.1, 1.3, '#674c3659');
    }
    c.restore();
  }
}
