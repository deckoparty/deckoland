import type Phaser from 'phaser';
import { CELL_W, cellCenter } from '../../shared/grid';
import type { GridTerrain } from '../../shared/grid-terrain';
import type { Rect } from '../../shared/map';
import type { BlueprintFall } from '../../shared/terrain-blueprint';

type Mark = {
  x: number;
  y: number;
  size: number;
  phase: number;
  period: number;
  drift: number;
};

const GRID_STRIDE = 4;
const FRAME_RATE = 20;
const MAX_MARKS = 52;
const VIEW_STEP = 64;
const HALF_TURN = Math.PI;
const LIGHT = 0xe1f4d9;
const COOL = 0xc6e3dd;
const INNER = 0x447f89;

function noise(i: number): number {
  let n = i | 0;
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return ((n ^ (n >>> 15)) >>> 0) / 0x100000000;
}

function rectOf(rings: GridTerrain['river']['rings']): Rect | null {
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const ring of rings)
    for (const p of ring) {
      x = Math.min(x, p.x);
      y = Math.min(y, p.y);
      right = Math.max(right, p.x);
      bottom = Math.max(bottom, p.y);
    }
  return Number.isFinite(x) ? { x, y, w: right - x, h: bottom - y } : null;
}

function crossing(rings: GridTerrain['river']['rings'], y: number): [number, number] | null {
  const hits: number[] = [];
  for (const ring of rings) {
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      if (a.y > y !== b.y > y) hits.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
  }
  hits.sort((a, b) => a - b);
  let best: [number, number] | null = null;
  for (let i = 0; i + 1 < hits.length; i += 2) {
    const a = hits[i]!;
    const b = hits[i + 1]!;
    if (!best || b - a > best[1] - best[0]) best = [a, b];
  }
  return best;
}

function sampleRiver(grid: GridTerrain): { baseY: number; rows: ([number, number] | null)[]; marks: Mark[] } {
  const box = rectOf(grid.river.rings);
  if (!box) return { baseY: 0, rows: [], marks: [] };
  const baseY = Math.floor(box.y / GRID_STRIDE) * GRID_STRIDE;
  const rows: ([number, number] | null)[] = [];
  for (let y = baseY; y <= box.y + box.h + GRID_STRIDE; y += GRID_STRIDE)
    rows.push(crossing(grid.river.rings, y + 0.01));
  const marks: Mark[] = [];
  for (let k = 0; k * 47 + 10 < box.h - 20; k++) {
    const y = box.y + 11 + k * 47;
    const n = 143 + k * 41;
    marks.push(makeMark(n, 0.27 + noise(n) * 0.18, y + noise(n + 3) * 15, 0.82));
    marks.push(makeMark(n + 9181, 0.55 + noise(n + 4) * 0.18, y + 19 + noise(n + 5) * 14, 0.72));
    if (k % 3 === 1) marks.push(makeMark(n + 6283, 0.45 + noise(n + 6) * 0.1, y - 8, 0.56));
  }
  marks.sort((a, b) => a.y - b.y);
  return { baseY, rows, marks };
}

function makeMark(seed: number, x: number, y: number, strength: number): Mark {
  return {
    x,
    y,
    size: strength * (13 + noise(seed + 29) * 24),
    phase: noise(seed + 31),
    period: 3.3 + noise(seed + 19) * 2.6,
    drift: 23 + noise(seed + 25) * 21,
  };
}

// Sample the real channel once. Leave enough room on both sides for the
// widest plume, even where a bank bends just below the lip.
function fallingWater(grid: GridTerrain, falls: readonly BlueprintFall[]) {
  const strands = [];
  for (const { upper, lower } of falls) {
    const a = cellCenter(upper),
      b = cellCenter(lower);
    const y = (a.y + b.y) / 2;
    for (let i = 0; i < 9; i++) {
      const seed = upper * 31 + i;
      const x = a.x + CELL_W * ((i + 0.2 + noise(seed) * 0.6) / 9 - 0.5);
      if (
        ![-9, 0, 10, 20, 28, 35].every((dy) => grid.river.contains(x - 6, y + dy) && grid.river.contains(x + 6, y + dy))
      )
        continue;
      strands.push({
        x,
        y,
        phase: noise(seed + 11),
        period: 0.42 + noise(seed + 17) * 0.25,
        size: 2.3 + noise(seed + 23) * 3.5,
      });
    }
  }
  return strands;
}

function pondMarks(grid: GridTerrain): Mark[] {
  const box = rectOf(grid.pond.rings);
  if (!box) return [];
  const result: Mark[] = [];
  for (let y = box.y + 25, row = 0; y < box.y + box.h - 10; y += 33, row++)
    for (let x = box.x + 23, col = 0; x < box.x + box.w - 12; x += 49, col++) {
      const seed = 2011 + row * 97 + col * 31;
      const px = x + (noise(seed) - 0.5) * 17;
      const py = y + (noise(seed + 5) - 0.5) * 9;
      if (grid.pond.contains(px, py)) result.push(makeMark(seed, px, py, 0.65));
    }
  return result;
}

function bayMarks(grid: GridTerrain): Mark[] {
  const result: Mark[] = [];
  // These are offshore reflections, beyond the active shore breakers. Leave
  // the shallow edge and each inlet's river flow to their dedicated painters.
  for (const [r, ring] of grid.land.rings.entries()) {
    let until = 60;
    let index = 0;
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      while (until < length) {
        const n = 3309 + r * 379 + index++ * 47;
        const distance = 96 + noise(n + 12) * 55;
        const x = a.x + (until * dx + distance * dy) / length;
        const y = a.y + (until * dy - distance * dx) / length;
        if (!grid.land.contains(x, y) && !grid.river.contains(x, y)) result.push(makeMark(n, x, y, 0.95));
        until += 114 + noise(n) * 56;
      }
      until -= length;
    }
  }
  return result;
}

function overlaps(x: number, y: number, radius: number, view: Rect): boolean {
  return x + radius >= view.x && x - radius <= view.x + view.w && y + radius >= view.y && y - radius <= view.y + view.h;
}

function quantized(view: Rect): Rect {
  const x = Math.floor(view.x / VIEW_STEP) * VIEW_STEP;
  const y = Math.floor(view.y / VIEW_STEP) * VIEW_STEP;
  return {
    x,
    y,
    w: Math.ceil((view.x + view.w) / VIEW_STEP) * VIEW_STEP - x,
    h: Math.ceil((view.y + view.h) / VIEW_STEP) * VIEW_STEP - y,
  };
}

function cycle(mark: Mark, seconds: number, quiet: boolean): number {
  return quiet ? 0.36 + mark.phase * 0.28 : (mark.phase + seconds / mark.period) % 1;
}

export class AWaterMotion {
  private readonly ink: Phaser.GameObjects.Graphics;
  private readonly river: ReturnType<typeof sampleRiver>;
  private readonly falls: ReturnType<typeof fallingWater>;
  private readonly pond: Mark[];
  private readonly bays: Mark[];
  private key = '';
  private readonly riverWater: (x: number, y: number) => boolean;
  private readonly pondWater: (x: number, y: number) => boolean;
  private readonly bayWater: (x: number, y: number) => boolean;

  constructor(scene: Phaser.Scene, grid: GridTerrain, depth: number, falls: readonly BlueprintFall[] = []) {
    this.ink = scene.add.graphics().setDepth(depth);
    this.river = sampleRiver(grid);
    this.falls = fallingWater(grid, falls);
    this.pond = pondMarks(grid);
    this.bays = bayMarks(grid);
    this.riverWater = (x, y) => grid.river.contains(x, y);
    this.pondWater = (x, y) => grid.pond.contains(x, y) && grid.land.contains(x, y);
    this.bayWater = (x, y) => !grid.land.contains(x, y) && !grid.river.contains(x, y);
  }

  paint(time: number, view: Rect, quiet: boolean): void {
    const frame = quiet ? 0 : Math.max(0, Math.floor(time * FRAME_RATE));
    const box = quantized(view);
    const key = `${frame}:${box.x}:${box.y}:${box.w}:${box.h}:${quiet}`;
    if (this.key === key) return;
    this.key = key;
    this.ink.clear();
    const t = frame / FRAME_RATE;
    // Let each thread accelerate over the lip and break into spreading
    // foam. The same frozen phases are used on every reduced-motion frame.
    for (const { x, y, phase, period, size } of this.falls) {
      if (!overlaps(x, y, 36, box)) continue;
      const p = (t / period + phase) % 1;
      const drop = Math.min(1, p / 0.74);
      const light = Math.sin(Math.PI * drop);
      if (light > 0.01)
        this.ink.fillStyle(0xf0ffff, 0.61 * light).fillEllipse(x, y - 4 + 25 * drop ** 1.5, size, 6 + 13 * light);
      const foam = (p + 0.26) % 1;
      this.ink.fillStyle(0xedffff, 0.84 * (1 - foam)).fillEllipse(x, y + 19 + 12 * foam, size + 6 * foam, 5 - 3 * foam);
      if (size > 2.8)
        this.ink
          .fillStyle(0xf5ffff, 0.82 * Math.sin(Math.PI * foam))
          .fillEllipse(x + 2, y + 20 - 7 * Math.sin(foam * Math.PI) + 5 * foam, 2.7, 2.7);
    }
    let count = 0;
    for (const mark of this.river.marks) {
      if (count >= MAX_MARKS || mark.y - 15 > box.y + box.h) break;
      if (mark.y + mark.drift + 15 < box.y) continue;
      const p = cycle(mark, t, quiet);
      const y = mark.y + p * mark.drift;
      if (this.falls.some((f) => Math.abs(f.y + 10 - y) < 24)) continue;
      const center = this.section(y);
      if (!center) continue;
      const [left, right] = center;
      const x = left + (right - left) * mark.x;
      if (!overlaps(x, y, mark.size, box)) continue;
      const length = mark.size * (0.88 + p * 0.22);
      const fade = Math.sin(HALF_TURN * p) ** 1.4;
      const lean = (mark.phase - 0.5) * 0.13;
      if (this.ripple(x, y, length, 1.5, lean, 1.24, LIGHT, 0.47 * fade, this.riverWater, 8)) count++;
      if (count < MAX_MARKS && mark.phase > 0.62)
        if (this.ripple(x + 2.5, y + 3.8, length * 0.73, 1, lean, 0.85, INNER, 0.2 * fade, this.riverWater, 8)) count++;
    }
    for (const [marks, water, bay] of [
      [this.pond, this.pondWater, false],
      [this.bays, this.bayWater, true],
    ] as const) {
      for (const mark of marks) {
        if (count >= MAX_MARKS) return;
        if (!overlaps(mark.x, mark.y, 32, box)) continue;
        const p = cycle(mark, t, quiet);
        const swell = Math.sin(HALF_TURN * p);
        const alpha = (bay ? 0.29 : 0.37) * swell ** 1.45;
        const x = mark.x + (p - 0.5) * (bay ? 6 : 2.5);
        const y = mark.y + p * (bay ? 4 : 2);
        const length = mark.size * (0.64 + p * 0.53);
        if (this.ripple(x, y, length, bay ? 1.1 : 2.6, 0, bay ? 1.35 : 1.1, COOL, alpha, water, bay ? 4 : 8)) count++;
      }
    }
  }

  private section(y: number): [number, number] | null {
    const index = (y - this.river.baseY) / GRID_STRIDE;
    const low = Math.floor(index);
    const a = this.river.rows[low];
    const b = this.river.rows[low + 1];
    if (!a || !b) return null;
    const u = index - low;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }

  private ripple(
    x: number,
    y: number,
    length: number,
    bow: number,
    lean: number,
    width: number,
    color: number,
    opacity: number,
    isWater: (x: number, y: number) => boolean,
    inset: number,
  ): boolean {
    if (opacity < 0.045) return false;
    const segments = 5;
    const start = x - length / 2;
    const dy = (u: number) => bow * 4 * (u - 0.5) ** 2 + lean * length * (u - 0.5);
    // Reject the whole glyph near a contour rather than letting a clipped line
    // pop at the edge. Check its swept footprint including a protective inset.
    for (let i = 0; i <= segments * 2; i++) {
      const u = i / (segments * 2);
      const px = start + length * u;
      const py = y + dy(u);
      if (!isWater(px - inset, py) || !isWater(px + inset, py) || !isWater(px, py - inset) || !isWater(px, py + inset))
        return false;
    }
    this.ink
      .lineStyle(width, color, opacity)
      .beginPath()
      .moveTo(start, y + dy(0));
    for (let i = 1; i <= segments; i++) this.ink.lineTo(start + (length * i) / segments, y + dy(i / segments));
    this.ink.strokePath();
    return true;
  }

  destroy(): void {
    this.ink.destroy();
  }
}
