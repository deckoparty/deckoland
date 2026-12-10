import { CELL_H, CELL_W } from '../../shared/grid';
import type { GridShape, GridTerrain } from '../../shared/grid-terrain';
import type { Rect } from '../../shared/map';
import { paintASurface } from './a-surfaces';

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
  // Fade the shallows in small steps. There is no hard contour on open water.
  glaze(g, '#cde6b9', 114, 12, 5, 0.017);
  g.fillStyle = grass;
  g.fill('evenodd');
  g.save();
  g.clip('evenodd');
  // Let the grass fade into dry sand without outlining the vegetation edge.
  g.strokeStyle = sand;
  for (let width = 96; width > 63; width -= 3) {
    g.lineWidth = width;
    g.globalAlpha = 0.071;
    g.stroke();
  }
  g.lineWidth = 64;
  g.globalAlpha = 1;
  g.stroke();
  // An inland material boundary follows the wider sandy cells, not the coast
  // outline. The width now grows into a place to walk instead of one ring.
  traceGrid(g, grid.beach);
  g.strokeStyle = sand;
  for (let width = 34; width > 4; width -= 3) {
    g.lineWidth = width;
    g.globalAlpha = 0.09;
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = sand;
  g.fill('evenodd');

  // Wet sand follows the actual waterline only.
  traceGrid(g, grid.land);
  glaze(g, '#ae8e65', 52, 2, 3, 0.021);
  g.restore();

  // Feather the shallows away at the mouth on the ocean side only.
  // This avoids a rectangular color cutoff where the two surfaces meet.
  g.save();
  traceGrid(g, grid.land);
  g.rect(box.x, box.y, box.w, box.h);
  g.clip('evenodd');
  traceGrid(g, grid.river);
  g.strokeStyle = water;
  for (let width = 52; width > 2; width -= 3) {
    g.lineWidth = width;
    g.globalAlpha = width > 28 ? 0.09 : 0.27;
    g.stroke();
  }
  g.restore();

  // Keep the inlet connected to the ocean, even outside the land mask.
  g.save();
  traceGrid(g, grid.river);
  g.clip('evenodd');
  paintWater();
  g.restore();

  g.save();
  traceGrid(g, grid.land);
  g.clip('evenodd');
  for (const shape of [grid.river, grid.pond]) {
    g.save();
    traceGrid(g, shape);
    g.clip('evenodd');
    paintWater();
    glaze(g, '#c4d9aa', 37, 3, 3.2, 0.019);
    // The screen-facing wall has a little depth. The opposite bank stays flush
    // and fades into water, so the channel is not outlined evenly on both sides.
    ribbon(g, shape, 0, 24, '#295f5c16');
    ribbon(g, shape, 0, 19, '#315f5940');
    ribbon(g, shape, 0, 13, '#987b53');
    ribbon(g, shape, 0, 10, '#ba9564');
    ribbon(g, shape, 0, 4.5, '#cba875');
    ribbon(g, shape, 0, 2, '#77895049');
    g.restore();
  }
  g.restore();
  g.restore();
}

function glaze(
  g: CanvasRenderingContext2D,
  color: string,
  widest: number,
  smallest: number,
  step: number,
  opacity: number,
): void {
  g.save();
  g.strokeStyle = color;
  g.globalAlpha = opacity;
  for (let width = widest; width >= smallest; width -= step) {
    g.lineWidth = width;
    g.stroke();
  }
  g.restore();
}

/** Project only the foreground-facing walls down into water. All strokes
 * are clipped to its exact grid contour; drawing never changes collision. */
function ribbon(g: CanvasRenderingContext2D, shape: GridShape, top: number, bottom: number, color: string): void {
  g.beginPath();
  for (const ring of shape.rings) {
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      if (b.x - a.x < 0.05) continue;
      g.moveTo(a.x, a.y + top);
      g.lineTo(b.x, b.y + top);
      g.lineTo(b.x, b.y + bottom);
      g.lineTo(a.x, a.y + bottom);
      g.closePath();
    }
  }
  g.fillStyle = color;
  g.fill();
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
