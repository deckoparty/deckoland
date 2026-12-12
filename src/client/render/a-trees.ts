import type Phaser from 'phaser';
import type { Point } from '../../shared/map';
import type { Season } from '../../shared/seasons';
import { grain } from './coast';
import { dab, daisy } from './meadow';

type Tree = 'meadow' | 'pine' | 'apple' | 'orange';
type Ink = CanvasRenderingContext2D;
type Tones = readonly [shade: string, middle: string, light: string, rim: string];

const tones: Record<Tree, Tones> = {
  meadow: ['#326b56', '#538d57', '#80b45c', '#bad871'],
  pine: ['#265756', '#367565', '#579975', '#8bb974'],
  apple: ['#34664d', '#548e52', '#80b556', '#bfda6d'],
  orange: ['#246559', '#3c895f', '#6bab59', '#acd766'],
};

function palette(kind: Tree, season: Season, seed: number): Tones {
  if (season === 'winter') return ['#436369', '#588479', '#94b2a2', '#edf5f0'];
  if (kind === 'pine') return tones.pine;
  if (season === 'autumn')
    return seed % 2 ? ['#985441', '#c86d40', '#eb9250', '#ffce67'] : ['#8c6641', '#be893a', '#e5b344', '#ffdb79'];
  if (season === 'summer') return ['#235c51', '#347a53', '#5da153', '#9cc75e'];
  return tones[kind];
}

/** The pivot stays at the roots; a passing gust travels across the whole orchard. */
export function swayTree(
  image: Phaser.GameObjects.Image,
  player: Point,
  t: number,
  dt: number,
  quiet: boolean,
  kick = 0,
): void {
  const dx = player.x - image.x,
    dy = player.y - image.y;
  const covered = Math.abs(dx) < image.displayWidth * 0.43 && dy < 0 && dy > -image.displayHeight * 0.74;
  const goal = covered ? 0.22 : 1;
  image.setAlpha(
    quiet || Math.abs(image.alpha - goal) < 0.003 ? goal : image.alpha + (goal - image.alpha) * Math.min(1, dt * 15),
  );
  const wave = t * 1.7 - image.x * 0.012 - image.y * 0.007;
  const breeze =
    (0.012 + 0.013 * Math.sin(t * 0.84 - image.x * 0.005)) * (Math.sin(wave) + 0.31 * Math.sin(2.2 * wave));
  image.setRotation(quiet ? 0 : breeze + kick);
}

function wood(g: Ink, bend: number): void {
  dab(g, 69, 104, 46, 10, '#33574524');
  dab(g, 66, 104, 28, 6, '#314e3e38');
  g.fillStyle = '#704a3a';
  g.beginPath();
  g.moveTo(45, 104);
  g.quadraticCurveTo(59, 100, 56, 83);
  g.lineTo(46 + bend, 71);
  g.lineTo(55 + bend, 70);
  g.lineTo(63, 81);
  g.lineTo(75 + bend, 68);
  g.lineTo(81 + bend, 71);
  g.lineTo(70, 86);
  g.quadraticCurveTo(70, 102, 84, 104);
  g.quadraticCurveTo(73, 107, 67, 103);
  g.quadraticCurveTo(61, 109, 57, 104);
  g.closePath();
  g.fill();
  dab(g, 61, 94, 4.4, 10, '#a56a42', 0.05);
  dab(g, 59, 95, 1.6, 6, '#da985a', 0.13);
  dab(g, 67, 94, 1.2, 3.5, '#ae7850', -0.12);
}

function leaves(g: Ink, x: number, y: number, ink: string, s: number): void {
  dab(g, x - 3 * s, y, 4.2 * s, 2.1 * s, ink, 0.6);
  dab(g, x + 3 * s, y - s, 4.6 * s, 2.3 * s, ink, -0.75);
}

function broadleaf(g: Ink, kind: Tree, seed: number, colors: Tones, season: Season): void {
  const [shade, mid, light, rim] = colors;
  // Overlap the masses from low to high. The lit scallop of each bough faces the same sky.
  const high = kind === 'apple' ? 4 : 0;
  const boughs = [
    [65, 62, 34, 25],
    [92, 59, 23, 21],
    [38, 57, 24, 23],
    [64, 51, 28, 25],
    [87, 43, 22, 22],
    [44, 42, 23, 21],
    [65, 32 + high, 24, 21],
  ] as const;
  for (const [i, [x, y, w, h]] of boughs.entries()) {
    const shift = grain(i * 57 + seed) * 5 - 2.5;
    const u = x + shift,
      v = y + shift * 0.6;
    dab(g, u, v, w, h, shade);
    dab(g, u - 1, v - 3, w - 1, h - 3, mid);
    if (i >= 2) {
      dab(g, u - 3, v - 8, w - 3, h - 8, light);
      dab(g, u - 10, v - 4, 10, 8, light);
      dab(g, u + 7, v - 8, 8, 10, light);
      if (season === 'winter') {
        dab(g, u - 3, v - h + 5, w * 0.77, 7, rim);
        dab(g, u + 6, v - h + 9, 8, 5, rim);
      } else if (i >= 4) {
        dab(g, u - 6, v - h + 4, 11, 5, rim, -0.32);
        dab(g, u + 5, v - h + 4, 5, 3, rim, 0.45);
      }
    }
  }
  for (let i = 0; i < 17; i++) {
    const a = 2.4 * i;
    const r = Math.sqrt(i / 17);
    const x = 65 + Math.cos(a) * r * 45;
    const y = 49 + Math.sin(a) * r * 33;
    leaves(g, x, y, i % 3 === 1 ? '#214c4938' : i % 2 ? '#fffaad6b' : '#e3ff863d', 0.42 + grain(seed + i) * 0.46);
    if (kind === 'meadow' && season === 'spring' && i % 4 === 1) daisy(g, x + 1, y - 3, 2.8, '#fff2df');
  }
  leaves(g, 71, 14 + high, rim, 0.96);
}

function pine(g: Ink, colors: Tones, snow: boolean): void {
  for (let i = 0; i < 3; i++) {
    const w = 50 - 9 * i,
      y = 88 - i * 18;
    const tier = (top: number, bottom: number, size: number, ink: string) => {
      g.beginPath();
      g.moveTo(62, top);
      for (let k = -1; k <= 1; k += 2) {
        g.moveTo(62, top);
        g.quadraticCurveTo(62 + k * size * 0.45, bottom - 15, 62 + k * size, bottom - 4);
        g.quadraticCurveTo(62 + k * size * 0.83, bottom + 2, 62 + k * size * 0.4, bottom - 1);
        g.quadraticCurveTo(62 + k * size * 0.3, bottom + 5, 62, bottom + 2);
      }
      g.fillStyle = ink;
      g.fill();
    };
    tier(y - 45, y, w, colors[0]);
    tier(y - 45, y - 6, w * 0.89, colors[1]);
    tier(y - 45, y - 11, w * 0.73, snow ? colors[3] : colors[2]);
    leaves(g, 52, y - 17, colors[3], 0.76);
    leaves(g, 68, y - 11, colors[3], 0.56);
  }
}

export function paintFruit(g: Ink, red: boolean): void {
  g.fillStyle = '#654432';
  g.fillRect(-0.8, -10, 1.6, 6);
  dab(g, 3.4, -9.7, 4.3, 2, '#284f40', -0.46);
  const dark = red ? '#ae3635' : '#d86823';
  const bright = red ? '#ff6251' : '#ffa634';
  for (const s of [-1, 1]) {
    const x = red ? 2.25 * s : 0;
    const r = red ? 5.8 : 7.6;
    dab(g, x, 0.9, r, 7.2, dark, 0.24 * s);
    dab(g, x - 0.5, -0.65, r - 0.25, 6.2, bright, 0.24 * s);
  }
  dab(g, -3, -3, 2.3, 1.4, '#fff3b9', -0.72);
  dab(g, 3, 1, 1.6, 1, '#ffe69b75', -0.16);
}

export function paintATree(
  g: Ink,
  w: number,
  h: number,
  kind: Tree,
  seed: number,
  ready = false,
  foot = 104 / 128,
  season: Season = 'spring',
): void {
  g.save();
  g.scale(w / 128, h / 128);
  g.translate(0, (foot - 104 / 128) * 128);
  const colors = palette(kind, season, seed);
  wood(g, ((seed % 7) - 3) * 0.7);
  if (kind === 'pine') pine(g, colors, season === 'winter');
  else broadleaf(g, kind, seed, colors, season);
  if (ready) {
    const red = kind === 'apple';
    for (const [x, y] of red
      ? ([
          [38, 46],
          [66, 39],
          [89, 61],
        ] as const)
      : ([
          [41, 58],
          [70, 32],
          [91, 55],
        ] as const)) {
      g.save();
      g.translate(x, y);
      dab(g, 1.5, 3, 9, 8, '#263f3955');
      paintFruit(g, red);
      g.restore();
    }
  }
  g.restore();
}
