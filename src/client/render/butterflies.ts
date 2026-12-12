import type { Point } from '../../shared/map';
import { villageMap } from '../../shared/village';
import type { Game } from '../app';
import { WINGS } from '../butterfly-walk';
import { distance } from '../world';
import { sparkle } from './field-life';
import { dab, daisy } from './meadow';
import type { View } from './props';

type Ink = CanvasRenderingContext2D;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, q: number) => a + (b - a) * q;

/** Same markings on the map, the walk and the return. A round tip, a heart notch and a swallowtail. */
export function butterfly(c: Ink, i: number, span = 1) {
  const { wing, edge, mark } = WINGS[i]!;
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign * span, 1);
    c.fillStyle = wing;
    c.strokeStyle = edge;
    c.lineJoin = 'round';
    c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(0, 0);
    if (i === 1) {
      c.bezierCurveTo(1, -10, 10, -14, 11, -8);
      c.bezierCurveTo(18, -10, 15, -1, 8, 1);
    } else {
      c.bezierCurveTo(3, -8, 11, -11, 14, i === 2 ? -11 : -7);
      c.quadraticCurveTo(16, -1, 8, 1);
    }
    if (i === 2) {
      c.quadraticCurveTo(10, 3, 9, 6);
      c.lineTo(11, 11);
      c.lineTo(6, 7);
    } else c.bezierCurveTo(14, 5, 9, 10, 4, 7);
    c.quadraticCurveTo(1, 7, 0, 1);
    c.fill();
    c.stroke();
    dab(c, 8, -4.1, 3.6, 1.55, mark, -0.57);
    dab(c, 6, 3.7, 1.72, 1.72, edge);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(0, -6, 3, -7);
    c.stroke();
    c.restore();
  }
  dab(c, 0, 1, 1.6, 5.7, '#563d37');
}

function drawWing(c: Ink, i: number, p: Point, t: number, s: number, quiet: boolean, tilt = 0) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(tilt);
  c.scale(s, s);
  butterfly(c, i, quiet ? 1 : 0.26 + 0.74 * Math.abs(Math.cos(t * 9.5 + i * 1.7)));
  c.restore();
}

function wild(p: Point, i: number, t: number, quiet: boolean): Point {
  if (quiet) return { x: p.x, y: p.y - 35 };
  const a = t * (1.45 + i * 0.24);
  return { x: p.x + Math.sin(a) * 24, y: p.y - 39 + Math.sin(a * 2) * 8 + Math.cos(a * 0.71) * 6 };
}

export function wingAt(game: Game, g: Point, quiet: boolean) {
  const walk = game.butterflies;
  for (const [i, wing] of WINGS.entries()) {
    const p = game.places[wing.place]!;
    if (!walk.has(i) && distance(g, wild(p, i, game.t, quiet)) < 23) return p;
  }
  return null;
}

export class ButterflyFlight {
  private readonly drift: Point[] = [];
  private last = 0;

  paint(c: Ink, game: Game, view: View): void {
    const walk = game.butterflies;
    const quiet = view.quiet;
    const time = quiet ? 0 : game.t;
    const home = game.places.home!;
    const t = game.t - walk.lastArrival;
    const p = game.p;
    const done = walk.finished;
    if (game.arriving || game.hut || game.climb || game.indoors) {
      this.drift.length = 0;
      if (done && game.indoors && !game.arriving && view.focusMix > 0.87) {
        const room = villageMap.rooms[game.slot]!;
        // A hanging paper mobile in the cutaway. Set well clear of the desk and avatar.
        for (let i = 0; i < 3; i++) {
          const x = room.cx + 15 + i * 9,
            y = room.cy - 42 + Math.sin(i * 3 + time * 1.8) * 1.1 + (i === 1 ? 8 : 0);
          c.strokeStyle = '#92532f9c';
          c.lineWidth = 0.65;
          c.beginPath();
          c.moveTo(x, room.cy - 58);
          c.lineTo(x, y);
          c.stroke();
          drawWing(c, i, { x, y }, 0, 0.31, true, 0.15 * Math.sin(i + time * 1.5));
        }
      }
      return;
    }
    for (const [i, wing] of WINGS.entries()) {
      const origin = game.places[wing.place]!;
      const known = walk.has(i);
      const courting = walk.waiting === i;
      const onWay = known && !done;
      const site = done ? home : origin;
      if (
        !onWay &&
        (Math.abs(p.x - site.x) > view.vw / view.scale + 170 || Math.abs(p.y - site.y) > view.vh / view.scale + 170)
      )
        continue;
      const phase = time * 2.2 + 2.1 * i;
      const base = wild(origin, i, time, quiet);
      if (!known && !courting) {
        // The shadow marks a place to stand, not another plantable or blocking object.
        dab(c, base.x, origin.y + 3, 9, 3, '#234a423d');
        if (!quiet) {
          for (let k = 0; k < 3; k++) {
            const a = time * 1.7 + k * 2.1;
            sparkle(c, base.x + 22 * Math.cos(a), base.y + 16 * Math.sin(a), 1 + 2 * Math.sin(a * 1.6) ** 2, '#fffde5');
          }
        }
        this.drift[i] = base;
        drawWing(c, i, base, time, 1.07, quiet, 0.21 * Math.sin(phase));
        continue;
      }
      if (courting && !game.route.length) {
        c.save();
        c.beginPath();
        c.ellipse(origin.x, origin.y + 7, 36, 10, 0, 0, 2 * Math.PI);
        c.lineWidth = 3;
        c.strokeStyle = '#446d588c';
        c.stroke();
        c.beginPath();
        c.ellipse(origin.x, origin.y + 7, 36, 10, 0, -Math.PI / 2, walk.progress * Math.PI * 2 - Math.PI / 2);
        c.lineCap = 'round';
        c.strokeStyle = '#fff5bb';
        c.stroke();
        c.restore();
      }
      const returning = done && !quiet && t < 1.25;
      const settle = quiet ? 1 : smooth(clamp((t - 0.07 * i) / 1.01));
      const reach = done || known ? 1 : quiet ? 0 : smooth(walk.progress);
      // Follow the player with different amounts of lag and settle into a loose arc when still.
      const perch = {
        x: p.x + [45, -45, 2][i]! + Math.sin(phase) * 10,
        y: p.y - (i === 2 ? 99 : 64) - Math.sin(phase * 1.5) * 6,
      };
      const arrival = known && walk.lastGuest === i && t < 0.6 && !quiet;
      const x = done ? home.x - 65 + (i - 1) * 30 + Math.sin(phase) * 10 : mix(base.x, perch.x, reach);
      const y = done
        ? home.y - 68 - Math.sin(i * 2 + time) * 9
        : mix(base.y, perch.y, reach) - Math.sin(reach * Math.PI) * 24;
      const previous = this.drift[i];
      const blend =
        quiet || !previous || Math.hypot(previous.x - x, previous.y - y) > 180
          ? 1
          : 1 - Math.exp(-(game.t - this.last) * (courting ? 18 : 8 - i));
      const spot = { x: mix(previous?.x ?? x, x, blend), y: mix(previous?.y ?? y, y, blend) };
      this.drift[i] = spot;
      if (returning) {
        const a = settle * Math.PI;
        // A final loop before landing. Do not accumulate the animated offset into the follower.
        this.drift[i] = { ...spot };
        spot.x += Math.cos(phase) * Math.sin(a) * 29;
        spot.y -= Math.sin(a) * 35;
        for (let j = 0; j < 6; j++) {
          const angle = j * 1.047 + i;
          daisy(c, x + Math.cos(angle) * settle * 53, y + Math.sin(angle) * settle * 42, 4.2 * Math.sin(a), wing.mark);
        }
      }
      if (arrival)
        for (let n = 0; n < 6; n++) {
          const angle = n * 1.047;
          sparkle(c, spot.x + Math.cos(angle) * t * 59, spot.y + Math.sin(angle) * t * 58, 4 * (1 - t / 0.6));
        }
      drawWing(c, i, spot, time, done ? 0.71 : known ? 0.76 : 1, quiet, 0.22 * Math.sin(phase));
    }
    this.last = game.t;
  }
}
