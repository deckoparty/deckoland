import type Phaser from 'phaser';
import { onIsland } from '../../shared/island';
import type { Point, Rect } from '../../shared/map';

/** Deterministic brush variation; never feeds the terrain or gardening seed. */
export function grain(seed: number): number {
  const n = Math.sin(seed * 78.233 + 3.17) * 42523.71;
  return n - Math.floor(n);
}

interface Bank {
  x: number;
  y: number;
  tx: number;
  ty: number;
  length: number;
}

function banks(shore: readonly Point[]): Bank[] {
  return shore.map((a, i) => {
    const b = shore[(i + 1) % shore.length]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { ...a, tx: (b.x - a.x) / length, ty: (b.y - a.y) / length, length };
  });
}

// Vertices follow the clockwise walkable shore; positive offset goes toward the sea.
function bankPoint(b: Bank, along: number, offset: number): Point {
  return { x: b.x + along * b.tx + b.ty * offset, y: b.y + along * b.ty - b.tx * offset };
}

export function seaFloor(g: CanvasRenderingContext2D, box: Rect): void {
  const sea = g.createLinearGradient(box.x, box.y, box.x + box.w * 0.6, box.y + box.h);
  sea.addColorStop(0, '#739ca7');
  sea.addColorStop(0.56, '#79a7b1');
  sea.addColorStop(1, '#6b99a8');
  g.fillStyle = sea;
  g.fillRect(box.x, box.y, box.w, box.h);

  g.lineCap = 'round';
  g.lineWidth = 1.4;
  for (let i = 0; i < 580; i++) {
    const x = box.x + grain(i * 7 + 25) * box.w;
    const y = box.y + grain(i * 7 + 35) * box.h;
    const w = 5 + grain(i + 92) * 23;
    g.strokeStyle = i % 3 ? '#c6e0dd56' : '#507d903b';
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w * 0.52, y - 2, x + w, y - 0.5);
    g.stroke();
  }
}

/** Wet sand, dune tufts and shell marks are painted ground, not separate click targets. */
export function shoreDetails(g: CanvasRenderingContext2D, shore: readonly Point[]): void {
  for (const [i, edge] of banks(shore).entries()) {
    for (let k = 0; k < edge.length / 4; k++) {
      const seed = i * 683 + k * 11;
      const along = 5 + grain(seed) * (edge.length - 10);
      const offset = 10 - grain(seed + 3) * 32;
      const { x, y } = bankPoint(edge, along, offset);
      const size = 0.45 + grain(seed + 4) * 1.2;
      g.fillStyle = offset > 5 ? '#efd9aa92' : k % 3 ? '#ab956939' : '#fbebc187';
      g.beginPath();
      g.ellipse(x, y, size * 2, size, -0.1, 0, Math.PI * 2);
      g.fill();
    }
    for (let k = 0; k < edge.length / 70; k++) {
      const seed = i * 569 + k * 13;
      const along = 12 + grain(seed + 4) * (edge.length - 24);
      const p = bankPoint(edge, along, -19 - grain(seed + 2) * 6);
      if (!onIsland(p.x, p.y, shore)) continue;
      const { x, y } = p;
      if ((i + k) % 3 === 0) {
        // Low clusters at the grass line, leaving most of the sand clear.
        for (let j = 0; j < 7; j++) {
          const h = 4 + grain(seed + j) * 11;
          const a = x + (j - 3) * (1.5 + grain(seed + 10) * 2);
          g.strokeStyle = j % 2 ? '#798c5a8e' : '#9b9b5c9e';
          g.lineWidth = 1.3;
          g.beginPath();
          g.moveTo(a, y + (j % 3));
          g.quadraticCurveTo(a, y - h * 0.55, a + (j - 3) * 1.8, y - h);
          g.stroke();
        }
      } else {
        g.fillStyle = k % 2 ? '#e7b298b8' : '#fbebcbec';
        g.beginPath();
        g.ellipse(x, y, 3.1, 1.9, -0.45, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

interface Breaker {
  edge: Bank;
  along: number;
  length: number;
  phase: number;
  period: number;
}

/** Draw only small, visible foam crests in the ocean. No full-size canvas updates per frame. */
export class Surf {
  private readonly crests: Breaker[] = [];
  private readonly ink: Phaser.GameObjects.Graphics;
  private key = '';

  constructor(
    scene: Phaser.Scene,
    private readonly shore: readonly Point[],
    depth: number,
    private readonly gridContains?: (x: number, y: number) => boolean,
  ) {
    this.ink = scene.add.graphics().setDepth(depth);
    for (const [i, edge] of banks(shore).entries()) {
      if (gridContains && edge.length < 29) continue;
      const count = Math.max(1, Math.round(edge.length / 112));
      const step = edge.length / count;
      for (let k = 0; k < count; k++) {
        const seed = 7 + i * 153 + k * 13;
        this.crests.push({
          edge,
          along: step * (k + 0.44 + grain(seed) * 0.12),
          length: step * (0.65 + grain(seed + 1) * 0.3),
          phase: grain(seed + 4),
          period: 4.2 + grain(seed + 5) * 2.6,
        });
      }
    }
  }

  paint(time: number, view: Rect, quiet: boolean): void {
    const t = quiet ? 0 : Math.floor(time * 24);
    // Overscan a quantized view so small camera adjustments don't redraw a static shore.
    const x = Math.floor(view.x / 64) * 64;
    const y = Math.floor(view.y / 64) * 64;
    const right = Math.ceil((view.x + view.w) / 64) * 64;
    const bottom = Math.ceil((view.y + view.h) / 64) * 64;
    const key = `${t}:${x}:${y}:${right}:${bottom}:${quiet}`;
    if (this.key === key) return;
    this.key = key;
    const g = this.ink;
    g.clear();
    for (const { edge, along, length, phase, period } of this.crests) {
      const mid = bankPoint(edge, along, 0);
      if (mid.x < x - 126 || mid.x > right + 126 || mid.y < y - 126 || mid.y > bottom + 126) continue;
      // A crest advances over the shallows, brightens, then dissolves below the wet sand line.
      const p = quiet ? 0.47 + phase * 0.34 : (phase + t / (24 * period)) % 1;
      const alpha = Math.sin(p * Math.PI) ** 1.5;
      if (this.gridContains) {
        // Swash eases toward the beach, widens, then dissolves behind the foam.
        const distance = 4 + 42 * (1 - p) ** 1.42;
        const span = length * (0.79 + 0.29 * p);
        this.crest(edge, along, span, distance + 3, 7.5 - 4.5 * p, 0.16 * alpha);
        this.crest(edge, along, span, distance, 1.3 + 0.65 * p, 0.54 * alpha);
      } else {
        const distance = 13 + 54 * (1 - p);
        this.crest(edge, along, length, distance + 12, 1.5, 0.24 * alpha);
        this.crest(edge, along, length * (0.79 + p * 0.29), distance, 2.5, 0.81 * alpha);
      }
    }
  }

  private crest(edge: Bank, along: number, length: number, offset: number, width: number, alpha: number): void {
    const points = Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      return bankPoint(edge, along + (u - 0.5) * length, offset + (u - 0.5) ** 2 * 18 + Math.sin(u * 9) * 1.6);
    });
    if (points.some(({ x, y }) => this.gridContains?.(x, y) ?? onIsland(x, y, this.shore))) return;
    const first = points[0]!;
    this.ink.lineStyle(width, 0xe5f2de, alpha).beginPath().moveTo(first.x, first.y);
    for (const { x, y } of points.slice(1)) this.ink.lineTo(x, y);
    this.ink.strokePath();
  }

  destroy(): void {
    this.ink.destroy();
  }
}
