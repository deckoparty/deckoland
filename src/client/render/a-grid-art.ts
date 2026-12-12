import { CELL_H, CELL_W } from '../../shared/grid';
import type { GridShape, GridTerrain } from '../../shared/grid-terrain';
import type { Point, Rect } from '../../shared/map';
import type { Season } from '../../shared/seasons';
import { paintASurface } from './a-surfaces';
import { scatterMeadow } from './meadow';

export function traceGrid(g: CanvasRenderingContext2D, shape: GridShape): void {
  g.beginPath();
  for (const ring of shape.rings) {
    if (!ring.length) continue;
    g.moveTo(ring[0]!.x, ring[0]!.y);
    for (const point of ring.slice(1)) g.lineTo(point.x, point.y);
    g.closePath();
  }
}

// Vary ground cover without moving the physics contour.
function traceMaterial(g: CanvasRenderingContext2D, shape: GridShape): void {
  g.beginPath();
  for (const ring of shape.rings) {
    const samples = ring.flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10));
      return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }));
    });
    const soft = samples.map((_, i) => {
      let x = 0,
        y = 0;
      for (let offset = -3; offset <= 3; offset++) {
        const p = samples[(i + offset + samples.length) % samples.length]!;
        const weight = 4 - Math.abs(offset);
        x += (p.x * weight) / 16;
        y += (p.y * weight) / 16;
      }
      return { x, y };
    });
    for (const [i, p] of soft.entries()) {
      const prev = soft[(i + soft.length - 1) % soft.length]!;
      const next = soft[(i + 1) % soft.length]!;
      const dx = next.x - prev.x,
        dy = next.y - prev.y;
      const d = Math.hypot(dx, dy) || 1;
      const uneven = 2.2 * Math.sin(p.x * 0.049 + p.y * 0.021) + 1.3 * Math.sin(p.x * 0.121 - p.y * 0.055);
      const x = p.x - (dy / d) * uneven,
        y = p.y + (dx / d) * uneven;
      if (!i) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
  }
}

function tile(kind: 'grass' | 'sand' | 'water', size: number, winter: boolean): HTMLCanvasElement {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = size;
  paintASurface(sheet.getContext('2d')!, kind, size, size, winter);
  return sheet;
}

export function paintGridIsland(
  g: CanvasRenderingContext2D,
  box: Rect,
  grid: GridTerrain,
  season: Season,
  places: Readonly<Record<string, Point>>,
  uplands?: GridShape,
): void {
  const winter = season === 'winter';
  const grass = g.createPattern(tile('grass', 480, winter), 'repeat')!;
  const sandTile = tile('sand', 192, winter);
  const sand = g.createPattern(sandTile, 'repeat')!;
  const seabed = document.createElement('canvas');
  seabed.width = seabed.height = sandTile.width;
  const seabedInk = seabed.getContext('2d')!;
  seabedInk.drawImage(sandTile, 0, 0);
  seabedInk.fillStyle = winter ? '#82aeb69a' : '#6caeaa9a';
  seabedInk.fillRect(0, 0, seabed.width, seabed.height);
  const underwaterSand = g.createPattern(seabed, 'repeat')!;
  const water = g.createPattern(tile('water', 256, winter), 'repeat')!;
  g.save();
  g.translate(-box.x, -box.y);
  const wash = g.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
  wash.addColorStop(0, winter ? '#526d8c26' : '#55959c26');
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
  traceGrid(g, uplands ? grid.beach : grid.land);
  // The beach continues as a shallow sand shelf under water. Fade the
  // material out with depth; don't add it to the navigable land path.
  g.strokeStyle = underwaterSand;
  for (let width = 134; width >= 5; width -= 4.3) {
    g.lineWidth = width;
    g.globalAlpha = width > 70 ? 0.014 : 0.077;
    g.stroke();
  }
  g.globalAlpha = 1;
  traceGrid(g, grid.land);
  g.fillStyle = grass;
  g.fill('evenodd');
  g.save();
  g.clip('evenodd');
  if (season === 'autumn' || season === 'summer') {
    g.fillStyle = season === 'autumn' ? '#eabb5869' : '#2798703b';
    g.fillRect(box.x, box.y, box.w, box.h);
  }
  if (!winter && grid.clearings) {
    traceMaterial(g, grid.clearings);
    glaze(g, '#d7bd82', 18, 2, 2, 0.062);
    g.fillStyle = sand;
    g.fill('evenodd');
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = season === 'autumn' ? '#e2c8b4' : '#e6deb9';
    g.fill('evenodd');
    g.restore();
  }
  // Older flat maps need a continuous rim. On raised islands the only
  // sand comes from the lowland beach mask, never the whole coastline.
  if (uplands) {
    traceGrid(g, uplands);
    g.rect(box.x, box.y, box.w, box.h);
    g.clip('evenodd');
  } else {
    traceGrid(g, grid.land);
    // Let the grass fade into dry sand without outlining the vegetation edge.
    g.strokeStyle = sand;
    for (let width = 80; width > 63; width -= 2) {
      g.lineWidth = width;
      g.globalAlpha = 0.078;
      g.stroke();
    }
    g.lineWidth = 64;
    g.globalAlpha = 1;
    g.stroke();
  }
  // An inland material boundary follows the wider sandy cells, not the coast
  // outline. The width now grows into a place to walk instead of one ring.
  traceMaterial(g, grid.beach);
  g.strokeStyle = sand;
  for (let width = 16; width > 2; width -= 2) {
    g.lineWidth = width;
    g.globalAlpha = 0.09;
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = sand;
  g.fill('evenodd');

  // Wet sand follows the actual waterline only.
  traceGrid(g, grid.land);
  glaze(g, winter ? '#8a8d81' : '#ad8f65', 53, 2, 2.8, 0.024);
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
    glaze(g, winter ? '#d7e8d9' : '#c4d9aa', 37, 3, 3.2, 0.019);
    // The screen-facing wall has a little depth. The opposite bank stays flush
    // and fades into water, so the channel is not outlined evenly on both sides.
    ribbon(g, shape, grid.land, 18, '#2d646122');
    ribbon(g, shape, grid.land, 13, '#37676242');
    ribbon(g, shape, grid.land, 9, winter ? '#989c95' : '#a58861');
    ribbon(g, shape, grid.land, 6, winter ? '#bacac2' : '#b69a70');
    ribbon(g, shape, grid.land, 1.5, winter ? '#eef6f0a0' : '#70865355');
    g.restore();
  }
  g.restore();
  g.restore();
  scatterMeadow(g, box, grid, season, places);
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
function ribbon(g: CanvasRenderingContext2D, shape: GridShape, land: GridShape, bottom: number, color: string): void {
  g.beginPath();
  for (const ring of shape.rings) {
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      // A tidal inlet opens directly into the ocean: no earthen dam
      // where a river contour ends at the island contour.
      if (b.x - a.x < 0.05 || !land.contains(a.x, a.y - 8)) continue;
      const scale = (p: { x: number; y: number }) => 0.85 + 0.15 * Math.sin(p.x * 0.053 + p.y * 0.062);
      const sa = scale(a),
        sb = scale(b);
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(b.x, b.y + bottom * sb);
      g.lineTo(a.x, a.y + bottom * sa);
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
    [18.8, 14.6, '#bb9d6c'],
    [17.7, 13.5, '#d9bc85'],
  ] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x - dx, y - dy, 2 * dx, 2 * dy, 7.5);
    if (mask & 1) g.rect(x - dx, 0, 2 * dx, y);
    if (mask & 2) g.rect(x, y - dy, x, 2 * dy);
    if (mask & 4) g.rect(x - dx, y, 2 * dx, y);
    if (mask & 8) g.rect(0, y - dy, x, 2 * dy);
    g.fill();
    // Fill the little grass notch where perpendicular arms join.
    for (const [sx, sy, bits] of [
      [1, -1, 3],
      [1, 1, 6],
      [-1, 1, 12],
      [-1, -1, 9],
    ] as const) {
      if ((mask & bits) !== bits) continue;
      const px = x + sx * dx,
        py = y + sy * dy,
        r = 2.7;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + sx * r, py);
      g.quadraticCurveTo(px, py, px, py + sy * r);
      g.closePath();
      g.fill();
    }
  }
  for (const [dx, dy, w, h, shade] of [
    [-10, -2, 4, 1.9, '#b6905434'],
    [9, 5, 4, 2.1, '#e9d6a050'],
    [2, -7, 2.2, 1.3, '#bc9a644d'],
    [-6, 7, 2.2, 1.2, '#e9d6a04f'],
  ] as const) {
    g.fillStyle = shade;
    g.beginPath();
    g.ellipse(x + dx, y + dy, w, h, -0.23, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
