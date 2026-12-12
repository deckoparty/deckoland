import { houseBox } from '../../shared/island';
import { gatherKind, RESOURCE_GAIN } from '../../shared/resources';
import { villageMap } from '../../shared/village';
import type { Game } from '../app';
import { chimney, houseShape } from './a-house';
import { FRUIT_BRANCH, ORCHARD_SIZE, paintFruit } from './a-trees';
import { grain } from './coast';
import { dab } from './meadow';
import type { View } from './props';
import type { Sky } from './weather';

type Ink = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
const ease = (t: number) => t * t * (3 - 2 * t);

function glow(c: Ink, x: number, y: number, r: number, light: string): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, light);
  g.addColorStop(1, '#ffd27700');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function smoke(c: Ink, x: number, y: number, t: number): void {
  c.save();
  for (let i = 0; i < 4; i++) {
    const q = (t * 0.315 + i * 0.25) % 1;
    c.globalAlpha = Math.sin(Math.PI * q) * 0.53;
    dab(c, x + q * q * 29 + Math.sin(q * 8 + t) * q * 4, y - q * 53 - 2, 3 + q * 9, 4 + q * 8, '#fff8e6');
  }
  c.restore();
}

/** The day is felt on the ground: blossom gusts in spring, spinning leaves in autumn,
 * a few slow, pulsing fireflies at dusk. Anchored to world patches, never to the viewport. */
export function fieldLife(c: Ink, game: Game, view: View, sky: Sky): void {
  if (game.arriving || game.hut || game.climb) return;
  const evening = sky.time === 'night' || sky.time === 'midnight' || sky.time === 'evening' || sky.time === 'dawn';
  const { x, y } = view.cam;
  const right = x + view.vw / view.scale,
    bottom = y + view.vh / view.scale;
  const t = game.t;
  for (const slot of [...game.homeSlots, ...game.npcHomeSlots()]) {
    const home = villageMap.homes[slot];
    if (!home) continue;
    const door = home.door;
    if (door.x < x - 140 || door.x > right + 190 || door.y < y - 80 || door.y > bottom + 270) continue;
    if (game.indoors && slot === game.slot) {
      const room = villageMap.rooms[slot]!;
      if (!view.quiet && view.focusMix > 0.9) smoke(c, room.cx - 50, room.cy - 100, t);
      continue;
    }
    const box = houseBox(door);
    const shape = houseShape(game.homeStyleAt(slot), slot);
    const [cx, cy] = chimney(shape);
    if (!view.quiet && view.focusMix < 0.1) smoke(c, box.x + (cx * box.w) / 190, box.y + cy, t + slot);
    if (!evening || view.focusMix > 0.1) continue;
    c.save();
    c.globalCompositeOperation = 'screen';
    const r = view.quiet ? 36 : 36 + Math.sin(t * 2.5 + slot) * 2;
    const win = box.x + ((shape === 'split' ? 66 : 63) * box.w) / 190;
    const sill = box.y + (shape === 'porch' ? 102 : 99);
    glow(c, door.x - 25, door.y - 54, r, '#ffb544aa');
    glow(c, win, sill, 51, '#ffa83999');
    c.fillStyle = '#ffe39bcb';
    c.fillRect(door.x - 27, box.y + 94, 4.5, 6);
    for (const side of [-1, 1])
      for (const row of [-1, 1]) {
        c.fillRect(win + side * 7 - 5.5, sill + row * 5 - 4, 11, 8);
        c.fillRect(door.x + side * 4 - 3, box.y + 96 + row * 3.5 - 2.5, 6, 5);
      }
    c.restore();
  }
  if (view.focusMix > 0.88 && game.indoors) {
    const room = villageMap.rooms[game.slot]!;
    glow(c, room.cx - 23, room.cy + 23, 33, evening ? '#ffdc69b0' : '#fff5bd5c');
    if (!view.quiet) {
      // Motes in the desk lamp, small enough not to pull attention from work.
      for (let i = 0; i < 5; i++) {
        const a = i * 5 + t * 0.54;
        dab(c, room.cx - 22 + Math.sin(a * 0.69) * 14, room.cy + 26 + Math.sin(a) * 12, 0.7, 0.7, '#fff7c188');
      }
    }
  }
  if (view.quiet || view.focusMix > 0.1 || sky.season === 'winter' || sky.weather !== 'clear') return;
  c.save();
  // Each mote lives and dies within a bounded cell; the culling margin includes its whole flight.
  for (let iy = Math.floor((y - 100) / 148); iy <= Math.floor((bottom + 100) / 148); iy++) {
    for (let ix = Math.floor((x - 110) / 180); ix <= Math.floor((right + 110) / 180); ix++) {
      const seed = ix * 103 + iy * 73;
      const a = grain(seed + 42),
        b = grain(seed + 20);
      if (b > 0.69) continue;
      const q = (t * (0.087 + 0.05 * b) + a) % 1;
      const u = ix * 180 + 180 * b,
        v = iy * 148 + 148 * grain(seed + 11);
      if (game.layout.walking.isWater(u, v)) continue;
      if (evening) {
        const px = u + 24 * Math.sin(q * tau),
          py = v + 14 * Math.sin(q * 2 * tau + a);
        c.globalAlpha = 0.12 + 0.87 * Math.sin(t * (1.2 + b) + a * 15) ** 4;
        glow(c, px, py, 16, '#fff754cf');
        dab(c, px, py, 2.1, 2.2, '#ffffb1');
      } else {
        const autumn = sky.season === 'autumn';
        const px = u + (q - 0.5) * 168 + Math.sin(q * 12) * 12;
        const py = v + (q - 0.5) * 105 + Math.sin(q * 15 + a) * 8;
        const color = autumn
          ? a > 0.5
            ? '#f09342'
            : '#bf6039'
          : sky.season === 'spring'
            ? a > 0.6
              ? '#fff8e8'
              : '#ffd0bf'
            : '#fff7ac';
        c.globalAlpha = Math.sin(q * Math.PI) * 0.87;
        dab(c, px, py, autumn ? 6 : 3.9, 0.65 + 2 * Math.abs(Math.sin(q * 17)), color, q * 12);
      }
    }
  }
  c.restore();
}

export function sparkle(c: Ink, x: number, y: number, r: number, ink = '#fff7ac'): void {
  c.fillStyle = ink;
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const d = (i % 2 ? 0.32 : 1) * r;
    c.lineTo(x + Math.cos((i * tau) / 8) * d, y + Math.sin((i * tau) / 8) * d * 1.22);
  }
  c.closePath();
  c.fill();
}

/** Called only after a successful local action or an authoritative reply. The body catches up
 * to the hand in 160 ms. At rest the eye can follow a picked fruit from branch to Decko. */
export function harvest(c: Ink, game: Game, quiet: boolean): void {
  const hit = game.harvestBeat;
  if (!hit || game.indoors || game.arriving) return;
  const age = game.t - hit.at;
  if (age > 1.28) return;
  const {
    point: { x, y },
    op,
    fruit,
  } = hit;
  const resource = gatherKind(op);
  const picking = op === 'fruit';
  const branch = fruit && game.layout.terrain.grid ? FRUIT_BRANCH[fruit] : undefined;
  const fromX = x + (branch ? (branch.x * ORCHARD_SIZE.width) / 128 : 0);
  const high = branch ? (-branch.y * ORCHARD_SIZE.height) / 128 : picking ? 72 : resource === 'wood' ? 33 : 6;
  const q = Math.min(1, age / 0.65);
  c.save();
  if (!quiet && q < 1) {
    const u = 1 - (1 - q) ** 2;
    c.globalAlpha = (1 - q) ** 0.72;
    const foliage = picking || op === 'weed' || op === 'pull-tree' || op === 'gather-wood';
    const soil = op === 'till' || op === 'lay' || op === 'sow' || op === 'level';
    for (let i = 0; i < (picking ? 3 : 8); i++) {
      const a = i * 2.4;
      const px = fromX + Math.cos(a) * u * (foliage ? 51 : 28),
        py = y - high + Math.sin(a) * u * 16 - 23 * Math.sin(Math.PI * q) + q * q * high * 0.64;
      if (foliage) dab(c, px, py, 6, 2.9, i % 2 ? '#588e44' : '#c1dd6e', a + q * 7);
      else if (soil) dab(c, px, py, 3.8, 2.4, i % 2 ? '#915536' : '#dc9c56', a + q * 7);
      else if (!resource && op !== 'water') sparkle(c, px, py, 5);
    }
    if (fruit) {
      const t = ease(Math.min(1, age / 0.58));
      c.translate(
        fromX + (game.p.x - fromX) * t,
        y - high + (game.p.y - y + high - 28) * t - Math.sin(Math.PI * t) * 42,
      );
      c.rotate((branch?.tilt ?? 0) + t * 0.8);
      const scale = (1.22 + Math.sin(t * Math.PI) * 0.25) * (1 - t ** 6);
      c.globalAlpha = 1;
      c.scale(scale, scale);
      paintFruit(c, fruit === 'apple');
    }
  }
  c.restore();
  const label = picking
    ? `${fruit === 'orange' ? '귤' : fruit === 'apple' ? '사과' : '과일'} +1`
    : resource
      ? `${resource === 'wood' ? '목재' : '돌'} +${RESOURCE_GAIN[resource]}`
      : op === 'reap'
        ? '수확!'
        : '';
  if (!label || age < (quiet ? 0 : 0.34)) return;
  const p = Math.max(0, (age - 0.34) / 0.94);
  c.save();
  c.translate(game.p.x, game.p.y - 76 - (quiet ? 0 : 19 * (1 - (1 - p) ** 3)));
  c.globalAlpha = quiet ? 1 : Math.min(1, p * 8, (1 - p) * 5);
  c.font = '800 15px system-ui';
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineWidth = 4;
  c.strokeStyle = '#fff8dc';
  c.strokeText(label, 0, 0);
  c.fillStyle = '#67452b';
  c.fillText(label, 0, 0);
  if (!quiet) for (const s of [-1, 1]) sparkle(c, s * 37, -6, Math.sin(p * Math.PI) * 6);
  c.restore();
}
