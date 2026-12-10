// A: quiet meadow, dry shore and calm water. Texture ink only; each repeat is
// periodic in both axes. Plants, furniture, shore foam and shadows stay separate.
export const A_TERRAIN_INK = {
  grass: '#a7bc79',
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
  grass: { color: [167, 188, 121], strength: [0.96, 0.86, 0.75], grid: [4, 3], seed: 163 },
  sand: { color: [232, 215, 174], strength: [0.71, 0.79, 0.88], grid: [4, 4], seed: 463 },
  water: { color: [126, 183, 185], strength: [0.64, 0.83, 0.92], grid: [3, 4], seed: 867 },
} as const;

function paintField(g: CanvasRenderingContext2D, kind: Surface, width: number, height: number): void {
  const { color, strength, grid, seed } = pigments[kind];
  const field = g.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const broad = tileNoise(u + 0.082, v + 0.117, grid[0], grid[1], seed);
      const fine = tileNoise(u, v, 11, 9, seed + 777);
      const grain = tileNoise(u + 0.043, v, 31, 29, seed + 329);
      const tone = broad * (kind === 'grass' ? 13 : 9) + fine * (kind === 'water' ? 2.0 : 4.1) + grain * 1.35;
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

function turf(g: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  // A few low meadow blades are accents, not a repeating carpet of identical grass stars.
  scatter(5, width, height, 25, (x, y, size) => {
    const s = scale * (0.7 + size * 0.39);
    wrapped(x, y, 13 * s, width, height, (px, py) => {
      g.save();
      g.translate(px, py);
      g.scale(s, s);
      g.rotate((size - 0.5) * 0.25);
      g.fillStyle = 'rgba(110, 138, 77, 0.12)';
      g.beginPath();
      g.ellipse(0, 0.6, 4.6, 1.55, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(115, 144, 79, 0.30)';
      g.beginPath();
      g.moveTo(-0.1, 1.2);
      g.quadraticCurveTo(-1.2, -5.7, -5.3, -5.0);
      g.quadraticCurveTo(-4.0, -1.1, -0.1, 1.2);
      g.moveTo(0.2, 1.3);
      g.quadraticCurveTo(-1.1, -8.1, 2.2, -7.3);
      g.quadraticCurveTo(3.0, -3.8, 0.2, 1.3);
      g.moveTo(0.5, 1.3);
      g.quadraticCurveTo(3.0, -4.7, 5.7, -3.6);
      g.quadraticCurveTo(4.3, 0.1, 0.5, 1.3);
      g.fill();
      g.strokeStyle = 'rgba(228, 231, 172, 0.20)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(0.8, -1.8);
      g.quadraticCurveTo(1.1, -4.3, 1.7, -5.5);
      g.stroke();
      g.restore();
    });
  });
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
export function paintASurface(g: CanvasRenderingContext2D, kind: Surface, width: number, height: number): void {
  width = Math.floor(width);
  height = Math.floor(height);
  if (width < 1 || height < 1) return;
  paintField(g, kind, width, height);
  g.save();
  g.resetTransform();
  const scale = Math.min(width, height) / 192;
  if (kind === 'grass') turf(g, width, height, scale);
  else if (kind === 'sand') sand(g, width, height, scale);
  else water(g, width, height, scale);
  g.restore();
}
