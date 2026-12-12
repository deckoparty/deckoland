import type Phaser from 'phaser';
import type { Point } from '../../shared/map';
import type { Season } from '../../shared/seasons';
import { grain } from './coast';
import { dab, daisy } from './meadow';

type Tree = 'meadow' | 'pine' | 'apple' | 'orange';
type Ink = CanvasRenderingContext2D;
type Tones = readonly [shade: string, middle: string, light: string, rim: string];

const tones: Record<Tree, Tones> = {
  meadow: ['#4b8054', '#71a356', '#92ba61', '#c0d97c'],
  pine: ['#32655c', '#437e65', '#619e78', '#93bc80'],
  apple: ['#467951', '#689e53', '#8bb85d', '#b8d676'],
  orange: ['#37765b', '#509762', '#75b264', '#abd474'],
};

function palette(kind: Tree, season: Season, seed: number): Tones {
  if (season === 'winter') return ['#436369', '#588479', '#94b2a2', '#edf5f0'];
  if (kind === 'pine') return tones.pine;
  if (season === 'autumn') {
    if (kind === 'orange') return ['#68683e', '#90934b', '#b5b04e', '#e3ce67'];
    if (kind === 'apple') return ['#976737', '#c7943f', '#e6b85a', '#fadb81'];
    return seed % 2 ? ['#985441', '#c86d40', '#eb9250', '#ffce67'] : ['#8c6641', '#be893a', '#e5b344', '#ffdb79'];
  }
  if (season === 'summer') return ['#32694d', '#478959', '#6aaa57', '#a0c966'];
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
  // One silhouette and a single pool of light. Leave the middle clear for fruit.
  const lean = grain(seed) * 10 - 5;
  const top = (kind === 'apple' ? 17 : 12) + grain(seed + 3) * 3;
  g.beginPath();
  g.moveTo(24, 43);
  g.bezierCurveTo(24, 32, 31, 24, 44 + lean, 25);
  g.bezierCurveTo(52 + lean, top - 6, 78 + lean, top - 4, 86 + lean, 28);
  g.bezierCurveTo(98, 28, 105, 36, 104, 47);
  g.bezierCurveTo(119, 63, 107, 83, 86, 81);
  g.bezierCurveTo(73, 91, 50, 89, 41, 81);
  g.bezierCurveTo(16, 84, 8, 58, 24, 43);
  g.fillStyle = shade;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = mid;
  g.beginPath();
  g.moveTo(9, 58);
  g.bezierCurveTo(24, 72, 35, 75, 49, 71);
  g.bezierCurveTo(61, 79, 77, 75, 85, 68);
  g.bezierCurveTo(100, 70, 109, 56, 106, 40);
  g.lineTo(106, 0);
  g.lineTo(9, 0);
  g.fill();
  g.fillStyle = season === 'winter' ? rim : light;
  g.beginPath();
  g.moveTo(12, 47);
  g.bezierCurveTo(27, 56, 37, 49, 42, 45);
  g.bezierCurveTo(56, 51, 72, 43, 77, 34);
  g.quadraticCurveTo(88, 36, 95, 24);
  g.lineTo(95, 0);
  g.lineTo(12, 0);
  g.fill();
  if (season !== 'winter') {
    leaves(g, 55 + lean, top + 10, rim, 0.86);
    dab(g, 34, 36, 4, 2, rim, -0.63);
  }
  leaves(g, kind === 'apple' ? 87 : 39, 63, '#24483236', 0.72);
  if (kind === 'meadow' && season === 'spring') {
    daisy(g, 39, 47, 3.5, '#fff2df');
    daisy(g, 47, 52, 2.3, '#fff2df');
    daisy(g, 86, 39, 3.2, '#fff2df');
  }
  g.restore();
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
    if (!snow && i === 2) leaves(g, 54, y - 18, colors[3], 0.76);
  }
}

// Branch coordinates are relative to the roots in the 128-unit tree stamp.
export const ORCHARD_SIZE = { width: 139, height: 151 };
export const FRUIT_BRANCH = {
  apple: { x: -19, y: -46, tilt: -0.17 },
  orange: { x: 19, y: -51, tilt: 0.16 },
};

export function paintFruit(g: Ink, red: boolean): void {
  g.fillStyle = '#694435';
  g.fillRect(-0.7, -9, 1.4, 5);
  dab(g, 3.2, -8.3, 3.9, 1.8, '#345f3e', -0.46);
  if (red) {
    g.beginPath();
    g.moveTo(0, -5.5);
    g.bezierCurveTo(10, -12, 10, 9, 0, 6.6);
    g.bezierCurveTo(-8, 10, -12, -12, 0, -5.5);
    g.fillStyle = '#e85c46';
    g.fill();
  } else {
    dab(g, 0, 0, 7.1, 6.6, '#ffa63a');
  }
  dab(g, -3.2, -2.6, 1.9, 1.1, '#ffebbe', -0.76);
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
  if (ready && (kind === 'apple' || kind === 'orange')) {
    // One harvest yields one fruit. Keep it below the sunlit edge, away from the leaf marks.
    const { x, y, tilt } = FRUIT_BRANCH[kind];
    g.translate(64 + x, 104 + y);
    g.rotate(tilt);
    g.scale(1.12, 1.12);
    paintFruit(g, kind === 'apple');
  }
  g.restore();
}
