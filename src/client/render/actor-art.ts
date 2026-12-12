import type Phaser from 'phaser';
import { avatarColor } from '../../shared/avatar';
import { type ImageKey, SPRITES, type SpriteFrame } from './atlas';

export function actorTexture(kind: string, step = 0): string {
  return `actor-${kind}-quarter-${step}`;
}

/** The atlas faces right with its tail trailing left; the game mirrors it for left travel. */
export function actorFoot(sprite: SpriteFrame, left = false): number {
  const foot = sprite.tail === 'right' ? 1 - sprite.foot : sprite.foot;
  return left ? 1 - foot : foot;
}

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const ctx = el.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** Area-filter the original painting before drawing it in the scene. Linear filtering alone skips pixels
 * when a 1,115px source is drawn only ~60px wide, especially along the feet and silhouette. */
function sample(source: CanvasImageSource, s: SpriteFrame, w: number, h: number): CanvasRenderingContext2D {
  let step = canvas(s.w, s.h);
  step.drawImage(source, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
  while (step.canvas.width > 2 * w) {
    const half = canvas(Math.ceil(step.canvas.width / 2), Math.ceil(step.canvas.height / 2));
    half.drawImage(step.canvas, 0, 0, half.canvas.width, half.canvas.height);
    step = half;
  }
  const out = canvas(w, h);
  out.drawImage(step.canvas, 0, 0, w, h);
  const { data } = out.getImageData(0, 0, w, h);
  // Strip low-alpha matte noise left by the source cutout, without hard-thresholding the edge.
  for (let i = 3; i < data.length; i += 4) data[i] = Math.max(0, (data[i]! - 12) * (255 / 243));
  out.putImageData(new ImageData(data, w, h), 0, 0);
  return out;
}

/** Split eyes from the painted body. Only dark ink is replaced; the body shading underneath
 * is interpolated using clean samples above/below the eye and keeps the source palette. */
function separateEyes(body: CanvasRenderingContext2D, sprite: SpriteFrame) {
  const { width: w, height: h } = body.canvas;
  const base = body.getImageData(0, 0, w, h);
  return sprite.eyes.map(([x0, y0, x1, y1]) => {
    const l = Math.floor(x0 * w);
    const t = Math.floor(y0 * h);
    const r = Math.ceil(x1 * w);
    const b = Math.ceil(y1 * h);
    const eye = canvas(r - l, b - t);
    const ink = eye.createImageData(r - l, b - t);
    for (let y = t; y < b; y++)
      for (let x = l; x < r; x++) {
        const i = (y * w + x) * 4;
        const above = ((t - 1) * w + x) * 4;
        const below = (b * w + x) * 4;
        const mix = (y - t + 1) / (b - t + 1);
        const skin = [0, 1, 2].map((c) => base.data[above + c]! * (1 - mix) + base.data[below + c]! * mix);
        const channel = skin.indexOf(Math.max(...skin));
        const loss = skin[channel]! - base.data[i + channel]!;
        if (loss < 12) continue;
        const j = ((y - t) * (r - l) + x - l) * 4;
        ink.data.set([49, 26, 13, (loss * 255) / Math.max(1, skin[channel]! - [49, 26, 13][channel]!)], j);
        base.data.set(skin, i);
      }
    body.putImageData(base, 0, 0);
    eye.putImageData(ink, 0, 0);
    return { canvas: eye.canvas, x: l, y: t };
  });
}

function walkingFrame(source: HTMLCanvasElement, liftLeft: boolean): HTMLCanvasElement {
  const { width: w, height: h } = source;
  const out = canvas(w, h);
  const baseline = Math.round(h * 0.77);
  out.drawImage(source, 0, 0);
  out.clearRect(0, baseline, w, h - baseline);
  for (let x = 0; x < w; x++) {
    const side = liftLeft ? 1 - x / w : x / w;
    const lift = Math.round(Math.max(0, Math.min(1, (side - 0.5) * 5)) * w * 0.047);
    out.drawImage(source, x, baseline, 1, h - baseline, x, baseline, 1, h - baseline - lift);
  }
  return out.canvas;
}

interface ShapeArt {
  body: HTMLCanvasElement[];
  grips: { left: number; right: number; y: number }[];
  face: HTMLCanvasElement;
  glasses: HTMLCanvasElement;
  litFace: HTMLCanvasElement;
  tone: number;
}

/** A common visual envelope and area, preserving the silhouette's aspect ratio. */
export function avatarSize(s: SpriteFrame): { w: number; h: number } {
  const scale = Math.min(72 / s.w, 54 / s.h, Math.sqrt(2970 / (s.w * s.h)));
  return { w: s.w * scale, h: s.h * scale };
}

const toneOf = (r: number, g: number, b: number) => 0.25 * r + 0.58 * g + 0.17 * b;

function toneBody(source: HTMLCanvasElement, tone: number, color: string): HTMLCanvasElement {
  const g = canvas(source.width, source.height);
  g.drawImage(source, 0, 0);
  const pixels = g.getImageData(0, 0, source.width, source.height);
  const channels = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < pixels.data.length; i += 4) {
    if (!pixels.data[i + 3]) continue;
    const d = Math.max(
      -0.5,
      Math.min(0.38, (toneOf(pixels.data[i]!, pixels.data[i + 1]!, pixels.data[i + 2]!) - tone) / 110),
    );
    for (const [j, c] of channels.entries()) pixels.data[i + j] = c + d * (d < 0 ? c : 255 - c);
  }
  g.putImageData(pixels, 0, 0);
  return g.canvas;
}

export class ActorArt {
  private readonly shapes = new Map<string, ShapeArt>();
  private readonly colors = new Map<string, Phaser.Textures.CanvasTexture>();

  constructor(
    private readonly textures: Phaser.Textures.TextureManager,
    images: Partial<Record<ImageKey, CanvasImageSource>>,
  ) {
    const w = 192;
    for (const [kind, s] of Object.entries(SPRITES)) {
      const h = Math.round((w * s.h) / s.w);
      const body = sample(images[s.image]!, s, w, h);
      const eyes = separateEyes(body, s);
      const { data } = body.getImageData(0, 0, w, h);
      let total = 0;
      let count = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i + 3]! > 200) {
          total += toneOf(data[i]!, data[i + 1]!, data[i + 2]!);
          count++;
        }
      const turned = canvas(w, h);
      const squeeze = 0.962;
      const shear = 0.027;
      turned.transform(squeeze, 0, -shear, 1, w * actorFoot(s) * (1 - squeeze) + h * shear, 0);
      // The body always trails to the left. The pose is mirrored as a whole for left travel.
      if (s.tail === 'right') {
        turned.translate(w, 0);
        turned.scale(-1, 1);
      }
      turned.drawImage(body.canvas, 0, 0);
      turned.resetTransform();
      turned.globalCompositeOperation = 'source-atop';
      const shade = turned.createLinearGradient(0, h * 0.35, w * 0.82, h * 0.66);
      shade.addColorStop(0, '#32221f2b');
      shade.addColorStop(0.7, '#57332103');
      shade.addColorStop(1, '#ffe0a314');
      turned.fillStyle = shade;
      turned.fillRect(0, 0, w, h);

      // Separate the face so body drag and squash don't rescale either eye.
      const face = canvas(w, h);
      const lit = canvas(w, h);
      const asleep = canvas(w, h);
      asleep.lineCap = 'round';
      asleep.strokeStyle = '#311a0d';
      asleep.lineWidth = 5;
      const glance = Math.round(w * (s.tail === 'left' ? 0.035 : 0.085));
      // Lens centres travel with this exact two-eye pose, including skewed faces.
      const glasses = canvas(w, h);
      const lenses = eyes.map((eye) => ({
        x: eye.x + glance + eye.canvas.width / 2,
        y: eye.y + eye.canvas.height / 2,
      }));
      const [left, right] = [lenses[0]!, lenses[1]!];
      const span = Math.hypot(right.x - left.x, right.y - left.y);
      glasses.translate((left.x + right.x) / 2, (left.y + right.y) / 2);
      glasses.rotate(Math.atan2(right.y - left.y, right.x - left.x));
      glasses.strokeStyle = '#553931';
      glasses.lineWidth = 4.5;
      const radius = span * 0.395;
      glasses.beginPath();
      glasses.moveTo(radius - span / 2, 0);
      glasses.quadraticCurveTo(0, -6, span / 2 - radius, 0);
      glasses.stroke();
      for (const side of [-1, 1]) {
        const x = (side * span) / 2;
        glasses.fillStyle = '#fffce522';
        glasses.beginPath();
        glasses.arc(x, 0, radius, 0, Math.PI * 2);
        glasses.fill();
        glasses.stroke();
        glasses.beginPath();
        glasses.arc(x, 0, radius * 0.77, 3.6, 4.43);
        glasses.strokeStyle = '#fff6ccb0';
        glasses.stroke();
        glasses.strokeStyle = '#553931';
      }
      textures.addCanvas(`glasses-${kind}`, glasses.canvas);
      for (const eye of eyes) {
        face.drawImage(eye.canvas, eye.x + glance, eye.y);
        lit.drawImage(eye.canvas, eye.x + glance, eye.y);
        const x = eye.x + glance;
        const y = eye.y + eye.canvas.height * 0.55;
        const width = eye.canvas.width;
        asleep.beginPath();
        asleep.moveTo(x + width * 0.14, y);
        asleep.quadraticCurveTo(x + width * 0.5, y + 7, x + width * 0.86, y);
        asleep.stroke();
      }
      lit.globalCompositeOperation = 'source-in';
      lit.fillStyle = '#f5e9d3';
      lit.fillRect(0, 0, w, h);
      const asleepLit = canvas(w, h);
      asleepLit.drawImage(asleep.canvas, 0, 0);
      asleepLit.globalCompositeOperation = 'source-in';
      asleepLit.fillStyle = '#f5e9d3';
      asleepLit.fillRect(0, 0, w, h);
      textures.addCanvas(`eyes-${kind}`, face.canvas);
      textures.addCanvas(`eyes-${kind}-lit`, lit.canvas);
      textures.addCanvas(`asleep-${kind}`, asleep.canvas);
      textures.addCanvas(`asleep-${kind}-lit`, asleepLit.canvas);
      const frames = [turned.canvas, walkingFrame(turned.canvas, true), walkingFrame(turned.canvas, false)];
      this.shapes.set(kind, {
        body: frames,
        grips: frames.map((frame) => {
          // Sample the opaque lower flank, well below the face and above the toes.
          // This makes the contact survive dye, a mirrored frame, and different body outlines.
          const row = Math.floor(h * 0.74);
          const line = frame.getContext('2d')!.getImageData(0, row, w, 1).data;
          let left = 0;
          let right = w - 1;
          while (left < right && line[left * 4 + 3]! < 180) left++;
          while (right > left && line[right * 4 + 3]! < 180) right--;
          return { left: left / w, right: right / w, y: row / h };
        }),
        face: face.canvas,
        glasses: glasses.canvas,
        litFace: lit.canvas,
        tone: total / count,
      });
    }
  }

  grip(kind: string, step: number, flipped: boolean, side: number) {
    const grip = this.shapes.get(kind)!.grips[step]!;
    const x = (flipped ? -side : side) < 0 ? grip.left : grip.right;
    return { x: flipped ? 1 - x : x, y: grip.y };
  }

  sprite(kind: string, requested: string) {
    const color = avatarColor(requested, kind);
    const ink = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
    const lit = toneOf(ink[0]!, ink[1]!, ink[2]!) < 83;
    const shape = this.shapes.get(kind)!;
    const key = `actor-${kind}-${color.slice(1)}`;
    let texture = this.colors.get(key);
    if (!texture) {
      const { width: w, height: h } = shape.body[0]!;
      texture = this.textures.createCanvas(key, w * 3, h)!;
      const g = texture.getContext();
      for (const [i, frame] of shape.body.entries()) {
        g.drawImage(toneBody(frame, shape.tone, color), i * w, 0);
        texture.add(actorTexture(kind, i), 0, i * w, 0, w, h);
      }
      texture.refresh();
      if (this.colors.size >= 25) {
        const oldest = this.colors.keys().next().value!;
        this.colors.delete(oldest);
        this.textures.remove(oldest);
      }
    } else this.colors.delete(key);
    this.colors.set(key, texture);
    return {
      body: key,
      face: `eyes-${kind}${lit ? '-lit' : ''}`,
      asleep: `asleep-${kind}${lit ? '-lit' : ''}`,
      atlas: texture.canvas,
      glasses: shape.glasses,
      eyes: lit ? shape.litFace : shape.face,
    };
  }

  portrait(g: CanvasRenderingContext2D, kind: string, color: string, x: number, y: number, w: number, h: number): void {
    const a = this.sprite(kind, color);
    g.drawImage(a.atlas, 0, 0, a.eyes.width, a.eyes.height, x, y, w, h);
    g.drawImage(a.eyes, x, y, w, h);
  }
}
