import { CELL_H, CELL_W } from '../../shared/grid';
import type { GridShape, GridTerrain } from '../../shared/grid-terrain';
import type { Rect } from '../../shared/map';
import { A_TERRAIN_INK as ink, paintASurface } from './a-surfaces';

export function traceGrid(g: CanvasRenderingContext2D, shape: GridShape): void {
  g.beginPath();
  for (const ring of shape.rings) {
    if (!ring.length) continue;
    g.moveTo(ring[0]!.x, ring[0]!.y);
    for (const point of ring.slice(1)) g.lineTo(point.x, point.y);
    g.closePath();
  }
}

function tile(kind: 'grass' | 'sand' | 'water', size: number): HTMLCanvasElement {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = size;
  paintASurface(sheet.getContext('2d')!, kind, size, size);
  return sheet;
}

export function paintGridIsland(g: CanvasRenderingContext2D, box: Rect, grid: GridTerrain): void {
  const grass = g.createPattern(tile('grass', 320), 'repeat')!;
  const sand = g.createPattern(tile('sand', 192), 'repeat')!;
  const water = g.createPattern(tile('water', 256), 'repeat')!;
  g.save();
  g.translate(-box.x, -box.y);
  const wash = g.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
  wash.addColorStop(0, '#55959c26');
  wash.addColorStop(0.56, '#c0eee000');
  wash.addColorStop(1, '#44777f30');
  const paintWater = () => {
    g.fillStyle = water;
    g.fillRect(box.x, box.y, box.w, box.h);
    g.fillStyle = wash;
    g.fillRect(box.x, box.y, box.w, box.h);
  };
  paintWater();

  g.lineJoin = 'round';
  traceGrid(g, grid.land);
  for (const [width, color] of [
    [112, '#d0e8c824'],
    [70, '#d3edcc34'],
    [30, '#d6efd07a'],
    [6, '#ecf3db9a'],
  ] as const) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  g.fillStyle = grass;
  g.fill('evenodd');
  g.save();
  g.clip('evenodd');
  g.lineWidth = 85;
  g.strokeStyle = ink.grassEdge;
  g.stroke();
  g.lineWidth = 74;
  g.strokeStyle = sand;
  g.stroke();
  g.lineWidth = 18;
  g.strokeStyle = '#bea57550';
  g.stroke();
  g.restore();

  // One continuous water surface through the river mouth: clear the beach
  // band inside the actual river mask, including its seaward portion.
  g.save();
  traceGrid(g, grid.river);
  g.clip('evenodd');
  paintWater();
  g.restore();

  g.save();
  traceGrid(g, grid.land);
  g.clip('evenodd');
  for (const shape of [grid.river, grid.pond]) {
    traceGrid(g, shape);
    g.lineWidth = 9;
    g.strokeStyle = '#7894557d';
    g.stroke();
    g.save();
    g.clip('evenodd');
    paintWater();
    g.lineWidth = 16;
    g.strokeStyle = '#bad9b63a';
    g.stroke();
    // A cast shade and a cut bank only on the downstream-facing rim.
    g.translate(0, 7);
    traceGrid(g, shape);
    g.lineWidth = 12;
    g.strokeStyle = '#527f7647';
    g.stroke();
    g.lineWidth = 5.5;
    g.strokeStyle = '#b29869d9';
    g.stroke();
    g.restore();
  }
  g.restore();
  g.restore();
}

/** Four connection bits: north/east/south/west. Adjacent arms meet flush. */
export function paintDirtTile(g: CanvasRenderingContext2D, mask: number): void {
  g.save();
  g.scale(2, 2);
  const x = CELL_W / 2;
  const y = CELL_H / 2;
  for (const [dx, dy, color] of [
    [20, 16, '#bfa36b'],
    [18.7, 14.5, '#dec38e'],
    [17.8, 13.5, '#e5cd9b'],
  ] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x - dx, y - dy, 2 * dx, 2 * dy, 8);
    g.fill();
    if (mask & 1) g.fillRect(x - dx, 0, 2 * dx, y);
    if (mask & 2) g.fillRect(x, y - dy, x, 2 * dy);
    if (mask & 4) g.fillRect(x - dx, y, 2 * dx, y);
    if (mask & 8) g.fillRect(0, y - dy, x, 2 * dy);
  }
  for (const [dx, dy, w, h, shade] of [
    [-10, -2, 4, 1.9, '#b6905434'],
    [9, 5, 4, 2.1, '#f9e9be9c'],
    [2, -7, 2.2, 1.3, '#bc9a644d'],
    [-6, 7, 2.2, 1.2, '#f9e9be88'],
  ] as const) {
    g.fillStyle = shade;
    g.beginPath();
    g.ellipse(x + dx, y + dy, w, h, -0.23, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
