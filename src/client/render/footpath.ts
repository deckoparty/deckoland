import type Phaser from 'phaser';
import { cellAt } from '../../shared/grid';
import { inRect } from '../../shared/map';
import { BRIDGE_LANDING, type Point } from '../../shared/village';
import type { Game } from '../app';
import { distance } from '../world';
import type { Sky } from './weather';

type Surface = 'grass' | 'sand' | 'wood' | 'earth' | 'snow' | 'wet';
type Scuff = Point & { at: number; surface: Surface; side: number; heading: Point };

/** Alternating scuffs and the walking line belong on the ground, under the player, trees and doorways. */
export class Footpath {
  private readonly ink: Phaser.GameObjects.Graphics;
  private feet: Scuff[] = [];
  private stride = 0;
  private side = 1;

  constructor(scene: Phaser.Scene) {
    this.ink = scene.add.graphics().setDepth(-9900);
  }

  reset(): void {
    this.feet = [];
    this.stride = 0;
    this.ink.clear();
  }

  private step(game: Game, sky: Sky, quiet: boolean): void {
    const { x, y } = game.p;
    const { garden, terrain } = game.layout;
    const bare = sky.season !== 'winter' && terrain.grid?.clearings?.contains(x, y);
    const kind = garden.groundKind(game.state.ground, cellAt(game.p), game.worldNow());
    const surface: Surface = inRect(BRIDGE_LANDING, x, y)
      ? 'wood'
      : sky.weather === 'rain'
        ? 'wet'
        : terrain.grid?.beach.contains(x, y)
          ? 'sand'
          : bare || (kind !== 'weed' && kind !== 'grass')
            ? 'earth'
            : sky.season === 'winter'
              ? 'snow'
              : 'grass';
    this.side *= -1;
    const pitch = { wood: 183, grass: 111, earth: 134, snow: 102, wet: 156, sand: 94 }[surface];
    game.sound.beep(pitch + this.side * 6, surface === 'wood' ? 0.058 : 0.037);
    if (quiet || surface === 'snow' || surface === 'wood') return;
    const d = game.heading;
    const side = this.side * (game.riding ? 22 : 9);
    this.feet.push({ x: x - side * d.y, y: y + side * d.x, at: game.t, heading: d, side: this.side, surface });
  }

  tick(game: Game, travel: Point, sky: Sky, quiet: boolean): void {
    if (game.arriving || game.indoors || game.hut || game.climb) {
      this.reset();
      return;
    }
    const g = this.ink.clear();
    const stride = Math.hypot(travel.x, travel.y);
    if (game.walked && stride < 18) {
      this.stride += stride;
      const interval = game.riding ? 51 : 32;
      if (this.stride >= interval) {
        this.stride %= interval;
        this.step(game, sky, quiet);
      }
    }
    if (quiet) this.feet = [];
    while (this.feet.length && game.t - this.feet[0]!.at > 1.5) this.feet.shift();
    for (const { x, y, at, surface, heading, side } of this.feet) {
      const age = game.t - at;
      const q = age / 0.4;
      if (surface === 'sand') g.fillStyle(0x966744, 0.27 * (1 - age / 1.5)).fillEllipse(x, y, 9, 5);
      if (q >= 1) continue;
      if (surface === 'wet') {
        g.lineStyle(1.5, 0xe8ffff, (1 - q) * 0.81).strokeEllipse(x, y, 8 + 21 * q, 4 + 10 * q);
        continue;
      }
      for (let i = 0; i < 3; i++) {
        const px = x - heading.x * q * 12 + side * (i - 1) * 10 * q;
        const py = y - heading.y * q * 12 + 2 - Math.sin(q * Math.PI) * (5 + i * 4);
        const color = surface === 'grass' ? (i === 0 ? 0x548951 : 0xe8f5b0) : 0xffebbf;
        g.fillStyle(color, (1 - q) * 0.84).fillEllipse(px, py, (1 - q) * 8 + 1, (1 - q) * 4 + 1);
      }
    }

    // Space stitches backwards from the real endpoint so they stay planted while walking.
    if (!game.target || game.idle === 'going-home' || !game.route.length) return;
    const end = game.route.at(-1)!;
    const pulse = quiet ? 0 : Math.sin((game.t - game.target.started) * 6);
    let cursor = end,
      gap = 21;
    for (let i = game.route.length - 2; i >= -1; i--) {
      const dest = game.route[i] ?? game.p;
      const span = distance(cursor, dest);
      for (; gap < span; gap += 19) {
        const t = gap / span;
        const x = cursor.x + (dest.x - cursor.x) * t,
          y = cursor.y + (dest.y - cursor.y) * t;
        const near = Math.min(1, Math.max(0, (Math.hypot(x - game.p.x, y - game.p.y) - 24) / 43));
        if (!near) continue;
        g.fillStyle(0x2b5445, 0.4 * near).fillCircle(x, y + 1, 3.6);
        g.fillStyle(0xfff9d2, 0.92 * near).fillCircle(x, y, 2.55);
      }
      gap -= span;
      cursor = dest;
    }
    g.lineStyle(5, 0x275544, 0.54).strokeEllipse(end.x, end.y, 26, 15);
    g.lineStyle(2.7, 0xfff7d6, 1).strokeEllipse(end.x, end.y, 26, 15);
    const y = end.y - 7 + pulse * 2.3;
    g.fillStyle(0x345c49).fillTriangle(end.x - 8, y - 9, end.x + 8, y - 9, end.x, y);
    g.fillStyle(0xffdb64).fillTriangle(end.x - 6, y - 9, end.x + 6, y - 9, end.x, y - 2);
  }
}
