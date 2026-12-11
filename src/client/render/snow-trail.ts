import type Phaser from 'phaser';
import { cellAt } from '../../shared/gardening';
import { inRect, type Point } from '../../shared/map';
import { BRIDGE_LANDING } from '../../shared/walkable';
import type { Game } from '../app';

const STRIDE = 14;
const TTL = 6.8;
const MAX_PRINTS = 148;
type Mark = Point & { at: number };
type Step = { carry: number; side: number };

export function snowyFooting(game: Game, x: number, y: number): boolean {
  const { walking, terrain, garden } = game.layout;
  if (!game.isClear(x, y) || inRect(BRIDGE_LANDING, x, y)) return false;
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
  private strides = new Map<string, Step>();
  private enabled = false;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(-9991);
  }

  reset(): void {
    this.marks = [];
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

  /** Distance-based footsteps are independent of frame cadence and never extend a network jump. */
  walk(id: string, from: Point, to: Point, now: number, clear: (x: number, y: number) => boolean): void {
    if (!this.enabled) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 32) {
      this.strides.delete(id);
      return;
    }
    if (distance < 0.14) return;
    const step = this.strides.get(id) ?? { carry: 0, side: -1 };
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

  paint(now: number): void {
    if (!this.enabled) return;
    let expired = 0;
    while (expired < this.marks.length && now - this.marks[expired]!.at >= TTL) expired++;
    if (expired) this.marks.splice(0, expired);
    this.graphics.clear();
    for (const { x, y, at } of this.marks) {
      const strength = Math.min(1, (TTL - now + at) / 2.6);
      this.graphics.fillStyle(0xfbfff8, strength * 0.66).fillEllipse(x - 0.25, y + 0.85, 8.8, 5.4);
      this.graphics.fillStyle(0x617b92, strength * 0.42).fillEllipse(x, y, 7.5, 4.5);
    }
  }
}
