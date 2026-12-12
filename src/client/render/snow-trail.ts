import type Phaser from 'phaser';
import { cellAt } from '../../shared/gardening';
import type { Point } from '../../shared/map';
import type { Game } from '../app';

const STRIDE = 14;
const TTL = 6.8;
const MAX_PRINTS = 148;
/** Cart wheels leave two continuous ruts: short dashes laid every few pixels on each side. */
const RUT_STEP = 7;
const RUT_GAP = 7.5;
const MAX_RUTS = 420;
/** A footprint, or a rut dash pointing along (ux, uy). */
type Mark = Point & { at: number; ux?: number; uy?: number };
type Step = { carry: number; side: number; riding: boolean };

export function snowyFooting(game: Game, x: number, y: number): boolean {
  const { walking, terrain, garden } = game.layout;
  if (!game.isClear(x, y) || walking.onBridge(x, y)) return false;
  if (terrain.grid?.beach.contains(x, y)) return false;
  // Leave the existing rim of bare wet sand free of snow marks.
  for (const [dx, dy] of [
    [28, 0],
    [-28, 0],
    [0, 28],
    [0, -28],
  ] as const) {
    const water = walking.waterAt(x + dx, y + dy);
    if (water === 'sea') return false;
  }
  const ground = garden.groundKind(game.state.ground, cellAt({ x, y }), game.worldNow());
  return ground === 'grass' || ground === 'weed';
}

export class SnowTrail {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private marks: Mark[] = [];
  private ruts: Mark[] = [];
  private strides = new Map<string, Step>();
  private enabled = false;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(-9991);
  }

  reset(): void {
    this.marks = [];
    this.ruts = [];
    this.strides.clear();
    this.graphics.clear();
  }

  active(winter: boolean, members: Map<string, unknown>): void {
    if (winter !== this.enabled) this.reset();
    this.enabled = winter;
    for (const id of this.strides.keys()) if (id !== 'me' && !members.has(id)) this.strides.delete(id);
  }

  get count(): number {
    return this.marks.length;
  }

  get rutCount(): number {
    return this.ruts.length;
  }

  /** Distance-based footsteps (or cart ruts) are independent of frame cadence and never extend a network jump. */
  walk(
    id: string,
    from: Point,
    to: Point,
    now: number,
    clear: (x: number, y: number) => boolean,
    riding = false,
  ): void {
    if (!this.enabled) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 32) {
      this.strides.delete(id);
      return;
    }
    if (distance < 0.14) return;
    const known = this.strides.get(id);
    const step = known && known.riding === riding ? known : { carry: 0, side: -1, riding };
    if (riding) return void this.roll(id, step, from, dx, dy, distance, now, clear);
    let along = STRIDE - step.carry;
    while (along <= distance) {
      const px = from.x + (dx * along) / distance - (dy * 3.8 * step.side) / distance;
      const py = from.y + (dy * along) / distance + (dx * 3.8 * step.side) / distance;
      if (clear(px, py)) {
        this.marks.push({ x: px, y: py, at: now });
        if (this.marks.length > MAX_PRINTS) this.marks.shift();
      }
      step.side *= -1;
      along += STRIDE;
    }
    step.carry = Math.max(0, Math.min(STRIDE, distance - (along - STRIDE)));
    this.strides.set(id, step);
  }

  private roll(
    id: string,
    step: Step,
    from: Point,
    dx: number,
    dy: number,
    distance: number,
    now: number,
    clear: (x: number, y: number) => boolean,
  ): void {
    const ux = dx / distance;
    const uy = dy / distance;
    let along = RUT_STEP - step.carry;
    while (along <= distance) {
      const cx = from.x + ux * along;
      const cy = from.y + uy * along;
      for (const side of [-1, 1]) {
        const x = cx - uy * RUT_GAP * side;
        const y = cy + ux * RUT_GAP * side;
        if (clear(x, y)) this.ruts.push({ x, y, at: now, ux, uy });
      }
      if (this.ruts.length > MAX_RUTS) this.ruts.splice(0, this.ruts.length - MAX_RUTS);
      along += RUT_STEP;
    }
    step.carry = Math.max(0, Math.min(RUT_STEP, distance - (along - RUT_STEP)));
    this.strides.set(id, step);
  }

  paint(now: number): void {
    if (!this.enabled) return;
    let expired = 0;
    while (expired < this.marks.length && now - this.marks[expired]!.at >= TTL) expired++;
    if (expired) this.marks.splice(0, expired);
    let old = 0;
    while (old < this.ruts.length && now - this.ruts[old]!.at >= TTL) old++;
    if (old) this.ruts.splice(0, old);
    this.graphics.clear();
    // Ruts first so footprints from walkers crossing them stay on top.
    const half = RUT_STEP * 0.8;
    for (const { x, y, at, ux = 1, uy = 0 } of this.ruts) {
      const strength = Math.min(1, (TTL - now + at) / 2.6);
      this.graphics.lineStyle(5.6, 0xfbfff8, strength * 0.62);
      this.graphics.lineBetween(x - ux * half - 0.25, y - uy * half + 0.9, x + ux * half - 0.25, y + uy * half + 0.9);
      this.graphics.lineStyle(3.6, 0x617b92, strength * 0.46);
      this.graphics.lineBetween(x - ux * half, y - uy * half, x + ux * half, y + uy * half);
    }
    for (const { x, y, at } of this.marks) {
      const strength = Math.min(1, (TTL - now + at) / 2.6);
      this.graphics.fillStyle(0xfbfff8, strength * 0.66).fillEllipse(x - 0.25, y + 0.85, 8.8, 5.4);
      this.graphics.fillStyle(0x617b92, strength * 0.42).fillEllipse(x, y, 7.5, 4.5);
    }
  }
}
