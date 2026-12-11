import { CAST_FLIGHT, FISH, type FishId, type Fishing } from '../../shared/fishing';
import type { Point } from '../../shared/map';

import { anglingPose, mix, type Reel, unitProgress } from './angling-pose';

export type { Reel } from './angling-pose';

function ellipse(c: CanvasRenderingContext2D, x: number, y: number, a: number, b: number, fill?: string): void {
  c.beginPath();
  c.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  } else c.stroke();
}

function ripples(c: CanvasRenderingContext2D, x: number, y: number, q: number, size: number): void {
  c.save();
  for (let i = 0; i < 2; i++) {
    const wave = unitProgress(q - i * 0.24);
    if (wave <= 0 || wave >= 1) continue;
    c.globalAlpha = (1 - wave) * 0.86;
    c.strokeStyle = '#fff6d7';
    c.lineWidth = 1.6 - wave * 0.6;
    const r = 5 + size * wave;
    ellipse(c, x, y, r, r * 0.57);
  }
  c.restore();
}

function droplets(c: CanvasRenderingContext2D, x: number, y: number, q: number, power: number): void {
  if (q < 0 || q >= 1) return;
  c.save();
  c.globalAlpha = 1 - q;
  for (let i = 0; i < 5; i++) {
    const tilt = i - 2;
    ellipse(
      c,
      x + tilt * (4 + power * q * 5),
      y - (11 - Math.abs(tilt)) * power * 4 * q * (1 - q),
      1.3,
      2.3,
      i % 2 ? '#b4e7da' : '#fff6d7',
    );
  }
  c.restore();
}

interface FishShape {
  width: number;
  contour: string;
  detail: string;
  eye: Point;
}

// Render-side only: the fishing rules choose the species. Coordinates here
// describe each animal at a comfortable illustration size, not its game odds.
const BIG_FISH: Partial<Record<string, FishShape>> = {
  shark: {
    width: 1.16,
    contour:
      'M-31 0L-19 -3Q-11 -7 -4 -6L1 -16L7 -7Q20 -7 28 -1Q31 1 27 3L14 7L8 13L5 7Q-11 9 -22 3L-36 11L-30 0L-35 -9Z',
    detail: 'M-15 2Q4 6 23 0L28 2Q6 11 -15 4Z',
    eye: { x: 18, y: -2 },
  },
  whale: {
    width: 1.24,
    contour:
      'M-36 -8Q-31 -14 -22 -8Q-21 -4 -17 -4Q-13 -10 4 -13Q18 -16 28 -8Q38 -2 33 7Q27 16 11 14L3 20L-2 13Q-14 11 -23 3Q-29 3 -35 -2L-39 -4Z',
    detail: 'M-16 5Q4 13 28 3L34 2Q29 14 12 13L2 12Z',
    eye: { x: 22, y: -1 },
  },
  tuna: {
    width: 1.16,
    contour:
      'M-27 -1L-31 -15Q-22 -10 -21 -4Q-13 -9 -4 -9L1 -15L6 -9Q17 -9 27 -2L31 0L27 3Q12 10 0 9L-5 13L-8 8L-22 3L-31 15Q-29 5 -27 -1Z',
    detail: 'M-14 2Q1 8 26 0L25 3Q8 11 -14 5Z',
    eye: { x: 19, y: -2.8 },
  },
  marlin: {
    width: 1.16,
    contour:
      'M-25 0L-32 -10L-31 -14Q-22 -7 -21 -4Q-11 -8 -5 -8L2 -19Q6 -20 10 -10L15 -7Q25 -6 27 -2L43 0L26 2Q19 7 5 8L-2 13L-4 8L-21 3L-31 13Z',
    detail: 'M-14 2Q1 7 26 -1L24 3Q9 10 -14 5Z',
    eye: { x: 19.4, y: -2.2 },
  },
  clownfish: {
    width: 0.78,
    contour: 'M-10 -1Q-9 -7 -3 -9Q1 -14 7 -10Q16 -10 20 -3Q24 4 16 9Q7 15 -3 9Q-7 7 -9 4L-16 8Q-22 3 -18 -7Z',
    detail: 'M-3 -10Q-7 0 -2 10L2 11Q-1 0 3 -11ZM8 -10Q4 0 10 10L15 8Q8 0 13 -8Z',
    eye: { x: 15.2, y: -2.4 },
  },
};

export function fishArt(c: CanvasRenderingContext2D, id: FishId, silhouette = false): void {
  const fish = FISH[id];
  const shape = BIG_FISH[id];
  if (shape) {
    c.scale(shape.width, shape.width);
    c.fillStyle = silhouette ? '#2c5861' : fish.color;
    c.fill(new Path2D(shape.contour));
    if (!silhouette) {
      c.fillStyle = fish.accent;
      c.fill(new Path2D(shape.detail));
      ellipse(c, shape.eye.x, shape.eye.y, 2.02, 1.91, '#fff0cc');
      ellipse(c, shape.eye.x + 0.54, shape.eye.y, 1.17, 1.13, '#40362c');
    }
    return;
  }
  const girth = id === 'carp' || id === 'bream' ? 8 : id === 'flounder' || id === 'goldfish' ? 9 : 5.5;
  c.scale(fish.size, fish.size);
  c.fillStyle = silhouette ? '#305e66' : fish.color;
  c.beginPath();
  c.moveTo(-9, -1);
  c.quadraticCurveTo(-2, -girth - 4, 8, -girth + 1);
  c.quadraticCurveTo(15, -girth + 3, 16, 0);
  c.quadraticCurveTo(9, girth + 3, -2, girth);
  c.quadraticCurveTo(-8, girth - 2, -11, 2);
  c.lineTo(-19, girth);
  c.quadraticCurveTo(-16, 1, -19, -girth);
  c.closePath();
  c.fill();
  if (silhouette) return;
  c.fillStyle = fish.accent;
  if (id === 'goldfish' || id === 'bream') {
    c.beginPath();
    c.moveTo(-8, 2);
    c.quadraticCurveTo(5, 5, 13, 0);
    c.quadraticCurveTo(7, 8, -7, 4);
    c.fill();
  } else {
    const n = id === 'minnow' ? 2 : 4;
    for (let i = 0; i < n; i++) {
      ellipse(
        c,
        -5 + i * 3.6,
        i % 2 ? 1.8 : -1.2,
        id === 'mackerel' ? 1.2 : 1.6,
        id === 'mackerel' ? 2.8 : 1.15,
        fish.accent,
      );
    }
  }
  ellipse(c, 9.6, -2.1, 1.8, 1.8, '#ffefd1');
  ellipse(c, 10.1, -2.2, 1.08, 1.08, '#40362c');
}

function rod(c: CanvasRenderingContext2D, pose: ReturnType<typeof anglingPose>): void {
  const { butt, grip, bend, tip, direction } = pose;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(butt.x, butt.y);
  c.lineTo(grip.x, grip.y);
  c.quadraticCurveTo(bend.x, bend.y, tip.x, tip.y);
  c.lineWidth = 3.4;
  c.strokeStyle = '#4a392f';
  c.stroke();
  c.beginPath();
  c.moveTo(grip.x, grip.y - 0.35);
  c.quadraticCurveTo(bend.x, bend.y - 0.35, tip.x, tip.y);
  c.lineWidth = 1.65;
  c.strokeStyle = '#ceab71';
  c.stroke();
  c.beginPath();
  c.moveTo((grip.x + bend.x) / 2, (grip.y + bend.y) / 2);
  c.quadraticCurveTo(bend.x, bend.y, tip.x, tip.y);
  c.lineWidth = 0.8;
  c.strokeStyle = '#795a3b';
  c.stroke();
  ellipse(c, grip.x + direction.x * 1.25, grip.y + 1, 3.15, 2.65, '#6d847c');
  ellipse(c, grip.x + direction.x * 1.25, grip.y + 1, 1.44, 1.15, '#edce9b');
  ellipse(c, tip.x, tip.y, 1.25, 1.15, '#826a50');
}

export function paintFishing(
  c: CanvasRenderingContext2D,
  player: Point,
  heading: Point,
  line: Fishing | null,
  reel: Reel | undefined,
  now: number,
  t: number,
  quiet: boolean,
): void {
  const pose = anglingPose(player, heading, line, reel, now, t, quiet);
  const { direction, float, eye, phase, tip, reelAge } = pose;
  c.save();
  c.lineCap = 'round';
  if (line && !pose.casting && phase !== 'gone') {
    const approach = quiet ? 1 : unitProgress((now - (line.castAt ?? now) - CAST_FLIGHT) / 1600);
    c.save();
    c.globalAlpha = phase === 'bite' ? 0.68 : 0.47;
    const separation = mix(28, 13, approach);
    c.translate(line.x + direction.x * separation, line.y + direction.y * separation * 0.55 + 6);
    c.rotate(Math.atan2(-direction.y * 0.45, -direction.x));
    c.scale(0.66, 0.52);
    fishArt(c, line.species ?? 'minnow', true);
    c.restore();
  }

  if (line) {
    const land = line.castAt === undefined ? 2 : (now - line.castAt - CAST_FLIGHT) / 420;
    if (!quiet && land >= 0 && land < 1) {
      ripples(c, line.x, line.y, Math.max(0.12, land), 18);
      droplets(c, line.x, line.y, land, 0.78);
    }
    if (phase === 'nibble' || phase === 'bite') {
      const q = phase === 'bite' ? (now - line.biteAt) / 440 : (t * 2.1) % 1;
      ripples(c, line.x, line.y, quiet ? 0.52 : 0.17 + (q % 1), phase === 'bite' ? 22 : 9);
      if (phase === 'bite') droplets(c, line.x, line.y, quiet ? 0.31 : q % 1, 1.05);
    }
  } else if (reel && reelAge < 1.35 && !quiet) {
    ripples(c, reel.line.x, reel.line.y, reelAge * 1.4, 24);
    droplets(c, reel.line.x, reel.line.y, reelAge * 1.8, reel.caught ? 1.4 : 0.7);
  }

  rod(c, pose);
  if (eye && float) {
    const sag = phase === 'bite' ? 2 : pose.flying ? 5 : 7;
    c.beginPath();
    c.moveTo(tip.x, tip.y);
    c.quadraticCurveTo(mix(tip.x, eye.x, 0.48), mix(tip.y, eye.y, 0.65) + sag, eye.x, eye.y);
    c.lineWidth = 2.15;
    c.strokeStyle = '#294f49aa';
    c.stroke();
    c.lineWidth = 1.13;
    c.strokeStyle = '#fff4d7';
    c.stroke();

    // Water contact and the little fastener are distinct points: the visible
    // cord is pinned to the fastener even while the float bobs or submerges.
    const dipped = phase === 'bite';
    if (!dipped) {
      ellipse(c, float.x, float.y + 0.7, 4.8, 2.4, '#305752aa');
      ellipse(c, float.x, float.y - 0.35, 4.4, 2.95, '#b44d3e');
      ellipse(c, float.x, float.y - 1.25, 3.75, 1.75, '#fff0c8');
    } else {
      ellipse(c, float.x, float.y + 1.0, 3.6, 1.75, '#406c68bb');
      ellipse(c, float.x, float.y - 0.65, 2.25, 1.3, '#cb5749');
    }
    c.beginPath();
    c.moveTo(eye.x, eye.y);
    c.lineTo(float.x, float.y - 0.6);
    c.lineWidth = 1.38;
    c.strokeStyle = '#553b37';
    c.stroke();
    ellipse(c, eye.x, eye.y, 1.35, 1.1, '#f3cd84');
  }
  if (line && phase === 'bite') {
    ellipse(c, line.x, line.y - 17, 6.45, 7.8, '#fff2cf');
    c.font = '900 11px system-ui';
    c.fillStyle = '#714337';
    c.textAlign = 'center';
    c.fillText('!', line.x, line.y - 13.5);
  }
  if (reel && pose.catchPoint) {
    const q = pose.reelProgress;
    c.translate(pose.catchPoint.x, pose.catchPoint.y);
    c.globalAlpha = Math.min(1, (1.35 - reelAge) * 4);
    const size = BIG_FISH[reel.line.species ?? 'minnow'];
    if (q > 0.72) ellipse(c, 0, 0, size && size.width > 1 ? 39 : 23, size && size.width > 1 ? 21 : 15, '#fff3c3df');
    c.rotate(quiet ? -0.13 : mix(-0.85 * (Math.sign(direction.x) || 1), -0.13, q));
    fishArt(c, reel.line.species ?? 'minnow');
  }
  c.restore();
}
