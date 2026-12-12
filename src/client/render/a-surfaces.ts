// A: quiet meadow, dry shore and calm water. Texture ink only; each repeat is
// periodic in both axes. Plants, furniture, shore foam and shadows stay separate.
export const A_TERRAIN_INK = {
  grass: '#a3b778',
  grassEdge: '#90ab68',
  bank: '#ad966f',
  bankShade: '#8c7e61',
  sand: '#e8d7ae',
  wetSand: '#c9be95',
  shallows: '#a2c9bd',
  water: '#7eb7b9',
  deepWater: '#72a9ae',
  foam: '#e4eee0',
} as const;

export const WINTER_TERRAIN_INK = {
  grass: '#e5eeeb',
  grassEdge: '#d2e2dc',
  sand: '#d6cfb8',
  wetSand: '#bcb8a7',
  water: '#82aeb6',
} as const;

type Surface = 'grass' | 'sand' | 'water';

const periodic = (value: number, period: number) => ((value % period) + period) % period;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

// A deterministic integer hash; every wrapped lookup uses exactly the same sample.
function unit(seed: number): number {
  let n = seed | 0;
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return ((n ^ (n >>> 15)) >>> 0) / 0x100000000;
}

function tileNoise(x: number, y: number, columns: number, rows: number, seed: number): number {
  x *= columns;
  y *= rows;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = smooth(x - ix);
  const v = smooth(y - iy);
  const at = (a: number, b: number) => unit(seed + periodic(a, columns) * 103 + periodic(b, rows) * 311);
  return mix(mix(at(ix, iy), at(ix + 1, iy), u), mix(at(ix, iy + 1), at(ix + 1, iy + 1), u), v) - 0.5;
}

const pigments = {
  grass: { color: [161, 195, 115], strength: [0.96, 0.86, 0.75], grid: [5, 4], seed: 163 },
  sand: { color: [232, 215, 174], strength: [0.71, 0.79, 0.88], grid: [4, 4], seed: 463 },
  water: { color: [98, 183, 188], strength: [0.64, 0.83, 0.92], grid: [3, 4], seed: 867 },
} as const;

const winterPigments = {
  grass: { color: [229, 238, 235], strength: [0.93, 0.72, 0.58], grid: [4, 4], seed: 61 },
  sand: { color: [214, 207, 184], strength: [0.74, 0.79, 0.86], grid: [4, 4], seed: 463 },
  water: { color: [130, 174, 182], strength: [0.57, 0.8, 0.94], grid: [3, 4], seed: 867 },
} as const;

function snow(g: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  scatter(Math.max(8, Math.round((width * height) / 7200)), width, height, 487, (x, y, amount) => {
    const s = (0.54 + amount * 0.75) * Math.min(1.35, scale);
    wrapped(x, y, 20 * s, width, height, (px, py) => {
      // Shallow soft wind-carved drifts in matte paper snow, not repeated white dots.
      g.save();
      g.translate(px, py);
      g.rotate(-0.19 + amount * 0.23);
      const ridge = g.createRadialGradient(0, 1, 0, 0, 0, 17 * s);
      ridge.addColorStop(0, amount > 0.48 ? '#f8fbf48c' : '#879ea33b');
      ridge.addColorStop(1, '#edf5f000');
      g.scale(1, 0.28 + amount * 0.23);
      g.fillStyle = ridge;
      g.beginPath();
      g.ellipse(0, 0, 17 * s, 17 * s, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    });
  });
}

function paintField(g: CanvasRenderingContext2D, kind: Surface, width: number, height: number, winter: boolean): void {
  const { color, strength, grid, seed } = (winter ? winterPigments : pigments)[kind];
  const field = g.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const broad = tileNoise(u + 0.082, v + 0.117, grid[0], grid[1], seed);
      const fine = tileNoise(u, v, 11, 9, seed + 777);
      const grain = tileNoise(u + 0.043, v, 31, 29, seed + 329);
      const tone = broad * (kind === 'grass' ? 18 : 11) + fine * (kind === 'water' ? 2.0 : 4.1) + grain * 1.35;
      const i = (y * width + x) * 4;
      field.data[i] = color[0] + tone * strength[0];
      field.data[i + 1] = color[1] + tone * strength[1];
      field.data[i + 2] = color[2] + tone * strength[2];
      field.data[i + 3] = 255;
    }
  }
  g.putImageData(field, 0, 0);
}

function wrapped(
  x: number,
  y: number,
  radius: number,
  width: number,
  height: number,
  draw: (x: number, y: number) => void,
): void {
  const dx = [0];
  const dy = [0];
  if (x < radius) dx.push(width);
  if (x > width - radius) dx.push(-width);
  if (y < radius) dy.push(height);
  if (y > height - radius) dy.push(-height);
  for (const shiftX of dx) for (const shiftY of dy) draw(x + shiftX, y + shiftY);
}

// Place small motifs in a stratified, irregular scatter with no painted tile outline.
function scatter(
  count: number,
  width: number,
  height: number,
  seed: number,
  draw: (x: number, y: number, size: number) => void,
): void {
  const phi = 0.6180339887498949;
  for (let i = 0; i < count; i++) {
    const x = periodic(i * phi + unit(seed + i * 47) * 0.18 + 0.98, 1) * width;
    const y = periodic((i + unit(seed + i * 53)) / count + 0.37, 1) * height;
    draw(x, y, unit(seed + i * 73 + 2));
  }
}

/** One flat, softly tapered blade; art only, no collision or baked shadow. */
function blade(g: CanvasRenderingContext2D, x: number, y: number, tipX: number, tipY: number, size: number): void {
  g.beginPath();
  g.moveTo(x - size * 0.8, y);
  g.quadraticCurveTo(tipX - size, tipY + size, tipX, tipY);
  g.quadraticCurveTo(tipX + size * 0.6, tipY + size * 2, x + size, y);
  g.fill();
}

function turf(g: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  scatter(Math.round((width * height) / 13950), width, height, 53, (x, y, amount) => {
    const s = Math.min(scale, 1.45) * (0.62 + amount * 0.46);
    wrapped(x, y, 12 * s, width, height, (px, py) => {
      g.fillStyle = amount < 0.56 ? '#859f6b6b' : '#b9ca856e';
      blade(g, px, py, px - 4.5 * s, py - 4.3 * s, s);
      blade(g, px + s, py, px + 3.7 * s, py - 6.1 * s, 0.86 * s);
      if (amount > 0.65) blade(g, px + s * 2, py + s, px + 7 * s, py - 2 * s, 0.72 * s);
    });
  });
}

/** The pickable weed is readable at actual game size without vivid green or gloss. */
export function paintAWeed(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#788e5355';
  g.beginPath();
  g.ellipse(64, 95, 22, 6, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#397754';
  blade(g, 62, 96, 44, 72, 4.8);
  blade(g, 66, 95, 78, 70, 3.9);
  g.fillStyle = '#639247';
  blade(g, 64, 95, 60, 63, 4.8);
  blade(g, 69, 95, 86, 81, 3.8);
}

function sand(g: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  scatter(24, width, height, 73, (x, y, size) => {
    const s = (0.45 + size * 0.86) * scale;
    wrapped(x, y, 3 * s, width, height, (px, py) => {
      g.fillStyle = size < 0.43 ? 'rgba(152, 123, 78, 0.13)' : 'rgba(255, 248, 221, 0.30)';
      g.beginPath();
      g.ellipse(px, py, s * 1.6, s * 0.65, size - 0.63, 0, Math.PI * 2);
      g.fill();
    });
  });
}

function water(g: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  scatter(9, width, height, 211, (x, y, size) => {
    const s = scale * (0.63 + size * 0.77);
    wrapped(x, y, 22 * s, width, height, (px, py) => {
      g.save();
      g.translate(px, py);
      g.scale(s, s);
      g.lineCap = 'round';
      g.lineWidth = 0.9;
      g.strokeStyle = 'rgba(228, 244, 230, 0.23)';
      g.beginPath();
      g.moveTo(-9, 0);
      g.quadraticCurveTo(-5, -1.0, -2, -0.85);
      g.quadraticCurveTo(4, -1.2, 10, -0.45);
      g.stroke();
      if (size > 0.53) {
        g.strokeStyle = 'rgba(78, 135, 151, 0.17)';
        g.beginPath();
        g.moveTo(-2, 2.4);
        g.quadraticCurveTo(1, 1.8, 6.5, 2.25);
        g.stroke();
      }
      g.restore();
    });
  });
}

/** Paint a standalone repeating area into its own texture canvas. */
export function paintASurface(
  g: CanvasRenderingContext2D,
  kind: Surface,
  width: number,
  height: number,
  winter = false,
): void {
  width = Math.floor(width);
  height = Math.floor(height);
  if (width < 1 || height < 1) return;
  paintField(g, kind, width, height, winter);
  g.save();
  g.resetTransform();
  const scale = Math.min(width, height) / 192;
  if (kind === 'grass') (winter ? snow : turf)(g, width, height, scale);
  else if (kind === 'sand') sand(g, width, height, scale);
  else water(g, width, height, scale);
  g.restore();
}

/** A broad field-edge shrub that stays quieter than trees or avatars. */
export function paintAShrub(g: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  g.save();
  g.scale(w / 92, h / 58);
  g.fillStyle = '#58693922';
  g.beginPath();
  g.ellipse(48, 48, 33, 6, 0, 0, Math.PI * 2);
  g.fill();
  const lift = (seed % 4) * 1.5;
  const body = new Path2D();
  body.moveTo(12, 44);
  body.bezierCurveTo(4, 36, 17, 23, 28, 24);
  body.bezierCurveTo(37, 11 - lift, 54, 15 - lift, 62, 23);
  body.bezierCurveTo(78, 18 + lift, 87, 30, 84, 40);
  body.bezierCurveTo(79, 49, 69, 47, 61, 49);
  body.bezierCurveTo(50, 53, 34, 48, 27, 49);
  body.quadraticCurveTo(15, 50, 12, 44);
  body.closePath();
  g.fillStyle = '#397659';
  g.fill(body);
  g.clip(body);
  g.fillStyle = '#649c5e';
  g.beginPath();
  g.moveTo(9, 35);
  g.bezierCurveTo(11, 15, 56, 7, 67, 19);
  g.bezierCurveTo(81, 17, 89, 24, 84, 32);
  g.bezierCurveTo(75, 37, 70, 33, 60, 38);
  g.bezierCurveTo(53, 42, 43, 36, 38, 38);
  g.bezierCurveTo(26, 43, 15, 40, 9, 35);
  g.fill();
  g.fillStyle = '#94bd69';
  for (const [x, y] of [
    [23, 30],
    [42, 23 - lift],
    [53, 26 - lift],
    [69, 32],
  ] as const) {
    blade(g, x, y, x - 6, y - 4, 2);
    blade(g, x + 1, y, x + 6, y - 6, 1.9);
  }
  g.restore();
}
