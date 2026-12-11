// The baby chameleon, drawn from simple shapes so its colour can change every frame.
// One painter, two surfaces: Phaser Graphics in the world, a 2D canvas for the shop and bag.
import type Phaser from 'phaser';
import { mixColor } from '../../shared/pet';

export interface PetPose {
  /** Body colour (#rrggbb). */
  color: string;
  /** Facing left mirrors the drawing. */
  left: boolean;
  /** Seconds, for the idle motion. */
  t: number;
  sleeping: boolean;
  /** Freezes the idle motion (reduced motion). */
  still: boolean;
  /** Per-pet offset so two chameleons never blink in step. */
  seed: number;
}

interface Pen {
  ellipse(x: number, y: number, rx: number, ry: number, color: string, alpha?: number): void;
  line(x1: number, y1: number, x2: number, y2: number, width: number, color: string): void;
  ring(x: number, y: number, r: number, width: number, color: string, from: number, to: number): void;
}

const num = (hex: string) => Number.parseInt(hex.slice(1), 16);

/** How far the tongue is out (0..1): a quick flick every few seconds. */
export function tongueOut(t: number, seed: number): number {
  const cycle = 3.4 + (seed % 7) * 0.31;
  const phase = (t + seed * 0.77) % cycle;
  return phase < 0.32 ? Math.sin((phase / 0.32) * Math.PI) : 0;
}

/** Each eye wanders on its own slow loop. */
export function eyeAngles(t: number, seed: number): [number, number] {
  return [Math.sin(t * 1.3 + seed) * 1.6 + Math.sin(t * 0.37) * 0.8, Math.cos(t * 0.9 + seed * 2.1) * 1.9];
}

/** Draws the chameleon centred on (x, y) at `scale` pixels per unit; it is about 30 units long. */
function paint(pen: Pen, x: number, y: number, scale: number, pose: PetPose): void {
  const flip = pose.left ? -1 : 1;
  const px = (u: number) => x + u * scale * flip;
  const py = (v: number) => y + v * scale;
  const s = (n: number) => n * scale;
  const body = pose.color;
  const dark = mixColor(body, '#1d2a1c', 0.35);
  const light = mixColor(body, '#ffffff', 0.4);
  const t = pose.still ? 0 : pose.t;

  // Curled tail behind.
  pen.ring(px(-12), py(1.5), s(4.4), s(2.4), body, 0, Math.PI * 2);
  pen.ellipse(px(-12), py(1.5), s(1.3), s(1.3), dark);
  // Feet gripping the head.
  for (const fx of [-6, -2, 3, 7]) pen.line(px(fx), py(4), px(fx + 1.2), py(7.5), s(1.8), dark);
  // Body, belly stripe and back crest.
  pen.ellipse(px(-1), py(0.5), s(10.5), s(6.4), body);
  pen.ellipse(px(-1), py(3), s(8), s(2.4), light, 0.75);
  for (const cx of [-7, -3, 1]) pen.ellipse(px(cx), py(-5.6), s(1.6), s(1.4), dark);
  // Head with its little helmet.
  pen.ellipse(px(9), py(-1.5), s(6.2), s(5.4), body);
  pen.ellipse(px(6.5), py(-6), s(3.4), s(2.6), dark);
  // Tongue.
  const tongue = pose.sleeping ? 0 : tongueOut(t, pose.seed);
  if (tongue > 0.02) {
    const end = 15 + tongue * 13;
    pen.line(px(14.5), py(0.5), px(end), py(0.5), s(1.1), '#e2637d');
    pen.ellipse(px(end), py(0.5), s(1.7), s(1.7), '#e2637d');
  }
  // Two turret eyes, each looking its own way.
  const [near, far] = eyeAngles(t, pose.seed);
  for (const [ex, ey, r, look] of [
    [8.4, -3.6, 2.3, far],
    [11, -2.6, 2.9, near],
  ] as const) {
    pen.ellipse(px(ex), py(ey), s(r), s(r), dark);
    if (pose.sleeping) {
      pen.line(px(ex - r * 0.6), py(ey), px(ex + r * 0.6), py(ey), s(0.8), '#1e2a1a');
      continue;
    }
    pen.ellipse(px(ex), py(ey), s(r * 0.68), s(r * 0.68), '#fffbea');
    const ox = Math.cos(look) * r * 0.32;
    const oy = Math.sin(look) * r * 0.32;
    pen.ellipse(px(ex + ox), py(ey + oy), s(r * 0.32), s(r * 0.32), '#1e2a1a');
  }
}

/** World drawing on a Phaser Graphics that the caller clears each frame. */
export function paintPetGraphics(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  scale: number,
  pose: PetPose,
): void {
  paint(
    {
      ellipse: (cx, cy, rx, ry, color, alpha = 1) => {
        g.fillStyle(num(color), alpha);
        g.fillEllipse(cx, cy, rx * 2, ry * 2);
      },
      line: (x1, y1, x2, y2, width, color) => {
        g.lineStyle(width, num(color), 1);
        g.lineBetween(x1, y1, x2, y2);
      },
      ring: (cx, cy, r, width, color, from, to) => {
        g.lineStyle(width, num(color), 1);
        g.beginPath();
        g.arc(cx, cy, r, from, to);
        g.strokePath();
      },
    },
    x,
    y,
    scale,
    pose,
  );
}

/** Shop shelf and bag preview on a 128x84 canvas. */
export function petPreview(canvas: HTMLCanvasElement, color = '#6fbf4a'): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.lineCap = 'round';
  paint(
    {
      ellipse: (cx, cy, rx, ry, c, alpha = 1) => {
        g.globalAlpha = alpha;
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      },
      line: (x1, y1, x2, y2, width, c) => {
        g.strokeStyle = c;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      },
      ring: (cx, cy, r, width, c, from, to) => {
        g.strokeStyle = c;
        g.lineWidth = width;
        g.beginPath();
        g.arc(cx, cy, r, from, to);
        g.stroke();
      },
    },
    canvas.width / 2,
    canvas.height / 2 + 2,
    canvas.width / 40,
    { color, left: false, t: 0.6, sleeping: false, still: false, seed: 1 },
  );
}
