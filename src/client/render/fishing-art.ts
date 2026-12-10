import { CAST_FLIGHT, FISH, type FishId, type Fishing, fishingPhase } from '../../shared/fishing';
import type { Point } from '../../shared/map';

export type Reel = { line: Fishing; caught: boolean; at: number };
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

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
    const wave = clamp(q - i * 0.24);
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

export function fishArt(c: CanvasRenderingContext2D, id: FishId, silhouette = false): void {
  const fish = FISH[id];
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
  const drawn = line ?? reel?.line;
  const from = drawn ?? { x: player.x + heading.x * 14, y: player.y + heading.y * 14 };
  const dir = Math.sign(from.x - player.x) || 1;
  const age = reel ? t - reel.at : Infinity;
  const reeling = !!reel && age < 0.66;
  const phase = line ? fishingPhase(line, now) : 'wait';
  const flight = phase === 'cast' && line?.castAt !== undefined ? clamp((now - line.castAt) / CAST_FLIGHT) : 1;
  const castSweep = quiet ? 0 : Math.sin(flight * Math.PI) * 12;
  const pull = !quiet && reeling ? Math.sin(clamp(age / 0.65) * Math.PI) * 18 : 0;
  const grip = { x: player.x + 13 * dir, y: player.y - 13 };
  const tip = { x: grip.x + (24 - pull * 0.36 - castSweep * 0.32) * dir, y: grip.y - 24 - pull - castSweep };
  c.save();
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(grip.x, grip.y);
  c.quadraticCurveTo(grip.x + 7 * dir, grip.y - 19, tip.x, tip.y);
  c.lineWidth = 3.2;
  c.strokeStyle = '#493d30';
  c.stroke();
  c.beginPath();
  c.moveTo(grip.x + 0.6 * dir, grip.y - 1);
  c.quadraticCurveTo(grip.x + 8 * dir, grip.y - 19, tip.x, tip.y);
  c.lineWidth = 1.1;
  c.strokeStyle = '#bd9b68';
  c.stroke();
  ellipse(c, grip.x + 3 * dir, grip.y - 3, 3.0, 2.6, '#5c7267');
  if (line) {
    let bob = 0;
    if (!quiet) {
      const hook =
        phase === 'bite'
          ? Math.min(5, 2.5 + Math.sin(t * 22) * 2)
          : phase === 'nibble'
            ? 1.4
            : Math.sin(t * 3.6) * 0.63;
      bob = phase === 'gone' ? 0 : hook;
    }
    const q = quiet ? 1 : flight;
    const x = mix(tip.x, line.x, q);
    const y = mix(tip.y, line.y + bob, q) - Math.sin(q * Math.PI) * 27;
    if (phase !== 'cast' && phase !== 'gone') {
      const approach = quiet ? 1 : clamp((now - (line.castAt ?? now) - CAST_FLIGHT) / 1600);
      c.save();
      c.globalAlpha = phase === 'bite' ? 0.64 : 0.43;
      c.translate(line.x + dir * (quiet ? 11 : mix(29, 8, approach)), line.y + 5);
      c.scale(-dir * 0.67, 0.5);
      fishArt(c, line.species ?? 'minnow', true);
      c.restore();
    }
    c.lineWidth = 1.2;
    c.strokeStyle = '#fdf3d2d9';
    c.beginPath();
    c.moveTo(tip.x, tip.y);
    c.quadraticCurveTo((tip.x + x) / 2, (tip.y + y) / 2 + (phase === 'bite' ? 0 : 7), x, y);
    c.stroke();
    ellipse(c, x, y, 4.3, phase === 'bite' ? 2.2 : 3, '#fff1ca');
    ellipse(c, x, y + 1.25, 4.0, 1.8, '#bc5344');
    ellipse(c, x - 0.9, y - 3, 1.8, 1.25, '#c75242');
    const land = line.castAt === undefined ? 2 : (now - line.castAt - CAST_FLIGHT) / 510;
    if (!quiet && land >= 0 && land < 1) {
      ripples(c, line.x, line.y, land, 18);
      droplets(c, line.x, line.y, land, 0.72);
    }
    if (phase === 'nibble' || phase === 'bite') {
      ripples(c, line.x, line.y, quiet ? 0.49 : (t * (phase === 'bite' ? 2.6 : 2)) % 1, phase === 'bite' ? 21 : 9);
      if (phase === 'bite') {
        droplets(c, line.x, line.y, quiet ? 0.36 : ((now - line.biteAt) / 430) % 1, 1);
        ellipse(c, line.x, line.y - 18, 7, 8, '#f7e4b5');
        c.font = '900 11px system-ui';
        c.fillStyle = '#61462c';
        c.textAlign = 'center';
        c.fillText('!', line.x, line.y - 14);
      }
    }
  }
  if (reel && age < 1.35) {
    const q = quiet ? 1 : clamp(age / 0.57);
    if (!quiet) {
      ripples(c, reel.line.x, reel.line.y, age * 1.4, 24);
      droplets(c, reel.line.x, reel.line.y, age * 1.8, reel.caught ? 1.4 : 0.7);
    }
    if (reeling && !quiet) {
      const x = mix(reel.line.x, player.x, q);
      const y = mix(reel.line.y, player.y - 56, q) - Math.sin(q * Math.PI) * 25;
      c.strokeStyle = '#fdf3d2d9';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(tip.x, tip.y);
      c.lineTo(x, y);
      c.stroke();
    }
    if (reel.caught) {
      const x = mix(reel.line.x, player.x, q);
      const y = mix(reel.line.y, player.y - 65, q) - Math.sin(q * Math.PI) * 25;
      c.translate(x, y);
      c.globalAlpha = Math.min(1, (1.35 - age) * 4);
      ellipse(c, 0, 0, 23, 15, '#fff3c3df');
      c.rotate(quiet ? -0.13 : mix(-0.85 * dir, -0.13, q));
      fishArt(c, reel.line.species ?? 'minnow');
    }
  }
  c.restore();
}
