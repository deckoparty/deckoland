// A continuous tile floor, with independent water, bridges and buildings. The map's coordinates
// are the shared collision/save coordinates, not pixels in a background collage.
import type Phaser from 'phaser';
import { HUT_ART, HUT_FOOTPRINT } from '../../shared/hut';
import { HARBOR, HARBOR_ART, houseBox } from '../../shared/island';
import type { Rect } from '../../shared/map';
import { type Shrub, shrubContact } from '../../shared/scenery';
import { legacyTerrain, riverEdges, type Terrain } from '../../shared/terrain';
import { type Point, villageMap } from '../../shared/village';
import { BRIDGE_LANDING } from '../../shared/walkable';
import { paintABridgeDeck, paintABridgeRail } from './a-bridge';
import { paintGridIsland, traceGrid } from './a-grid-art';
import { paintAHouse, paintAHouseShadow, paintARoofSnow, paintAShop } from './a-house';
import { paintAPalm } from './a-palm';
import { paintAShrub, paintASurface } from './a-surfaces';
import { paintATree } from './a-trees';
import { AWaterMotion } from './a-water-motion';
import { CAMERA_SEA_MARGIN } from './camera';
import { grain as random, Surf, seaFloor, shoreDetails } from './coast';
import { makeTerraceArt, paintTerraceLinks, paintTerraces, type TerraceArt } from './terrace-art';

const TILE = 192;
const GROUND = -9999;
const DENSITY = 2;
export const MEADOW_TEXTURE = 'meadow-tile';

const ROOFS = {
  original: ['#65746b', '#4d5d58'],
  coral: ['#a77761', '#816054'],
  mint: ['#748a71', '#58705e'],
  blue: ['#637989', '#4d5e6c'],
  plum: ['#877486', '#6d5d70'],
} as const;
type Roof = keyof typeof ROOFS;
const roofing = (slot: number) => (['original', 'mint', 'coral', 'blue', 'blue'] as const)[slot] ?? 'original';
const roofKey = (roof: Roof) => `home-${roof}`;

function turfNoise(x: number, y: number, div: number, seed: number): number {
  const u = (x * div) / TILE;
  const v = (y * div) / TILE;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const sx = smooth(u - i);
  const sy = smooth(v - j);
  const sample = (a: number, b: number) => random(seed + (a % div) + (b % div) * div);
  const top = sample(i, j) * (1 - sx) + sample(i + 1, j) * sx;
  const bottom = sample(i, j + 1) * (1 - sx) + sample(i + 1, j + 1) * sx;
  return top * (1 - sy) + bottom * sy - 0.5;
}

function ell(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, ink: string | CanvasGradient) {
  g.fillStyle = ink;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

function poly(g: CanvasRenderingContext2D, fill: string | CanvasGradient, p: readonly (readonly [number, number])[]) {
  g.fillStyle = fill;
  g.beginPath();
  for (const [i, [x, y]] of p.entries())
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  g.closePath();
  g.fill();
}

function softContact(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha = '4d') {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gradient = g.createRadialGradient(0, 0, rx * 0.24, 0, 0, rx);
  gradient.addColorStop(0, `#384638${alpha}`);
  gradient.addColorStop(1, '#38463800');
  ell(g, 0, 0, rx, rx, gradient);
  g.restore();
}

/** Shared surface across all world positions, including negative x in the orchard. */
function meadow(textures: Phaser.Textures.TextureManager): HTMLCanvasElement {
  const texture = textures.createCanvas(MEADOW_TEXTURE, TILE, TILE)!;
  const g = texture.getContext();
  const field = g.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const i = (y * TILE + x) * 4;
      const texture = turfNoise(x, y, 4, 83) * 2.1 + turfNoise(x, y, 15, 17) * 1.7;
      const grain = (random(i) - 0.5) * 4;
      field.data.set([164 + texture + grain, 181 + texture + grain, 125 + texture + grain * 0.8, 255], i);
    }
  g.putImageData(field, 0, 0);
  texture.refresh();
  return texture.canvas;
}

function polygonPath(g: CanvasRenderingContext2D, points: readonly Point[], xOffset = 0): void {
  g.beginPath();
  for (const [i, { x, y }] of points.entries()) {
    if (i) g.lineTo(x - xOffset, y);
    else g.moveTo(x - xOffset, y);
  }
  g.closePath();
}

function lineRiver(g: CanvasRenderingContext2D, vertices: readonly Point[], { x: riverLeft, y, h }: Rect): void {
  g.beginPath();
  for (const [i, a] of vertices.entries()) {
    const before = vertices[(i - 1 + vertices.length) % vertices.length]!;
    const after = vertices[(i + 1) % vertices.length]!;
    const bend = a.y <= y || a.y >= y + h ? 0 : 0.39;
    const x = a.x - riverLeft;
    const enterX = x + (before.x - a.x) * bend;
    const enterY = a.y + (before.y - a.y) * bend;
    if (!i) g.moveTo(enterX, enterY);
    else g.lineTo(enterX, enterY);
    g.quadraticCurveTo(x, a.y, x + (after.x - a.x) * bend, a.y + (after.y - a.y) * bend);
  }
  g.closePath();
}

function water(g: CanvasRenderingContext2D, box: Rect, terrain: Terrain) {
  const { x: riverLeft, y: top, w, h } = box;
  g.translate(0, -top);
  polygonPath(g, terrain.shore, riverLeft);
  g.clip();
  if (terrain === legacyTerrain) lineRiver(g, terrain.river, box);
  else polygonPath(g, terrain.river, riverLeft);
  g.lineJoin = 'round';
  g.lineWidth = 20;
  g.strokeStyle = '#81906492';
  g.stroke();
  g.lineWidth = 12;
  g.strokeStyle = '#999171';
  g.stroke();
  const stream = g.createLinearGradient(w * 0.25, top, w * 0.62, top + h);
  stream.addColorStop(0, '#77a3aa');
  stream.addColorStop(0.5, '#89b3b1');
  stream.addColorStop(1, '#78a9ac');
  g.fillStyle = stream;
  g.fill();
  g.save();
  g.clip();
  g.lineWidth = 24;
  g.strokeStyle = '#a4c5ad73';
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = '#d0d5b765';
  g.stroke();
  g.lineWidth = 1.3;
  g.lineCap = 'round';
  for (let i = 0; i < 104; i++) {
    const x = random(i * 7 + 2) * w;
    const y = top + random(i * 7 + 3) * h;
    const length = 7 + random(i * 7 + 4) * 18;
    g.strokeStyle = i % 3 ? '#d0dfd253' : '#546e784c';
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + length * 0.53, y - 2.6, x + length, y - 0.8);
    g.stroke();
  }
  for (const [x, y, r] of [
    [962, 80, 13],
    [889, 168, 15],
    [920, 331, 10],
    [909, 670, 13],
    [944, 817, 16],
  ] as const) {
    const [left, right] = riverEdges(terrain.river, y);
    const px = (terrain === legacyTerrain ? x : (left + right) / 2) - riverLeft;
    ell(g, px, y + 3, r * 1.45, r * 0.48, '#b6ccc48b');
    poly(g, '#747d79', [
      [px - r, y + 2],
      [px - r * 0.72, y - 8],
      [px, y - 12],
      [px + r * 0.85, y - 5],
      [px + r, y + 2],
      [px, y + 6],
    ]);
    poly(g, '#a9aca2', [
      [px - r * 0.72, y - 8],
      [px, y - 12],
      [px + r * 0.85, y - 5],
      [px + 1, y],
      [px - r, y + 2],
    ]);
  }
  g.restore();
}

function walkway(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#465b5754';
  g.fillRect(3, 8, w - 4, h - 2);
  g.fillStyle = '#72634f';
  g.fillRect(1, 0, w - 2, h - 4);
  for (let x = 2, n = 0; x < w - 2; x += 14, n++) {
    const d = Math.floor(random(n + 14) * 17);
    g.fillStyle = `rgb(${164 + d},${138 + d},${106 + d})`;
    g.fillRect(x, 1, Math.min(13, w - 2 - x), h - 9);
    g.fillStyle = '#e4ceb647';
    g.fillRect(x + 2, 4, 1, h - 16);
  }
}

function railing(g: CanvasRenderingContext2D, w: number) {
  g.fillStyle = '#685d4d';
  g.fillRect(4, 10, w - 8, 7);
  g.fillStyle = '#a08869';
  g.fillRect(4, 9, w - 8, 3.5);
  for (let x = 4; x < w - 2; x += (w - 11) / 4) {
    g.fillStyle = '#705e4b';
    g.fillRect(x, 6, 6, 18);
    g.fillStyle = '#bdab89';
    g.fillRect(x, 5, 5, 3);
  }
}

/** Low cedar roofs, plaster walls and rectangular doors. No grass baked around their feet. */
function building(g: CanvasRenderingContext2D, w: number, h: number, doorMix: number, roof: Roof, shop: boolean) {
  g.save();
  g.scale(w / 190, h / 150);
  const [tile, shade] = ROOFS[roof];
  const door = Math.max(76, Math.min(140, 190 * doorMix));
  softContact(g, 93, 137, 94, 13, '44');
  poly(g, '#b4ada0', [
    [18, 78],
    [48, 55],
    [64, 80],
    [64, 135],
    [18, 119],
  ]);
  const plaster = g.createLinearGradient(0, 78, 0, 140);
  plaster.addColorStop(0, '#eee7d9');
  plaster.addColorStop(1, '#d6ccb8');
  poly(g, plaster, [
    [64, 76],
    [169, 69],
    [169, 127],
    [64, 135],
  ]);
  poly(g, '#978973', [
    [18, 115],
    [64, 131],
    [169, 123],
    [169, 129],
    [64, 137],
    [18, 121],
  ]);
  // Ridge, near plane, and eaves share vertices so the two roof surfaces read as one object.
  poly(g, '#758374', [
    [11, 72],
    [46, 28],
    [79, 74],
    [70, 82],
  ]);
  const pitch = g.createLinearGradient(0, 31, 0, 75);
  pitch.addColorStop(0, tile);
  pitch.addColorStop(1, shade);
  poly(g, pitch, [
    [46, 28],
    [148, 22],
    [181, 65],
    [79, 74],
  ]);
  poly(g, shade, [
    [11, 72],
    [70, 79],
    [79, 74],
    [181, 65],
    [178, 73],
    [80, 83],
    [70, 87],
    [11, 78],
  ]);
  g.save();
  g.beginPath();
  g.moveTo(46, 28);
  g.lineTo(148, 22);
  g.lineTo(181, 65);
  g.lineTo(79, 74);
  g.closePath();
  g.clip();
  for (const y of [37, 47, 57, 67]) {
    g.strokeStyle = '#16262130';
    g.lineWidth = 1.15;
    g.beginPath();
    g.moveTo(43, y);
    g.lineTo(180, y - 10);
    g.stroke();
  }
  g.restore();
  // The side wall faces the shadow; windows and a door carry the scale of the building.
  poly(g, '#586761', [
    [28, 97],
    [47, 103],
    [47, 117],
    [28, 111],
  ]);
  const win = door < 106 ? 132 : 72;
  g.fillStyle = '#8c7e68';
  g.fillRect(win - 2, 96, 30, 24);
  g.fillStyle = '#708a8a';
  g.fillRect(win, 98, 26, 20);
  g.fillStyle = '#a5bab5';
  g.fillRect(win + 2, 99, 22, 4);
  g.fillStyle = '#d3c7ad';
  g.fillRect(win + 12, 98, 2, 21);
  g.fillStyle = '#a18a70';
  g.fillRect(door - 17, 94, 34, 39);
  g.fillStyle = shop ? '#656e62' : '#8e765e';
  g.fillRect(door - 14, 96, 28, 37);
  if (shop) {
    g.fillStyle = '#d0c5ae';
    g.fillRect(door - 12, 100, 24, 14);
    g.fillStyle = '#6a7770';
    g.fillRect(door - 10, 102, 20, 10);
    // 2026-12-10: a striped awning and a readable signboard so the shop reads as a shop from afar.
    const awning = { x: door - 40, y: 80, w: 80, h: 13 };
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#fff6e2' : '#43ad7f';
      g.fillRect(awning.x + i * 10, awning.y, 10, awning.h);
      g.beginPath();
      g.arc(awning.x + i * 10 + 5, awning.y + awning.h, 5, 0, Math.PI);
      g.fill();
    }
    g.fillStyle = '#00000018';
    g.fillRect(awning.x, awning.y + awning.h + 4, awning.w, 3);
    g.fillStyle = '#fff6e2';
    g.beginPath();
    g.roundRect(door - 24, 60, 48, 17, 6);
    g.fill();
    g.strokeStyle = '#8a5f3c';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#5b4330';
    g.font = '800 11px system-ui';
    g.textAlign = 'center';
    g.fillText('상점', door, 73);
  }
  ell(g, door + 7, 118, 1.5, 1.5, '#dfc18b');
  poly(g, '#c6bcaa', [
    [door - 20, 132],
    [door + 20, 132],
    [door + 25, 141],
    [door - 25, 141],
  ]);
  g.restore();
}

function foliage(g: CanvasRenderingContext2D, w: number, h: number, tree: boolean, seed: number) {
  const cx = w / 2;
  const foot = h * 0.84;
  softContact(g, cx + w * 0.04, foot, w * 0.49, h * (tree ? 0.1 : 0.18), '4e');
  if (tree) {
    poly(g, '#776b55', [
      [cx - w * 0.1, foot],
      [cx - w * 0.046, foot - h * 0.29],
      [cx + w * 0.06, foot - h * 0.29],
      [cx + w * 0.11, foot],
      [cx + w * 0.045, foot + 2],
    ]);
    poly(g, '#9b896f', [
      [cx - w * 0.1, foot],
      [cx - w * 0.046, foot - h * 0.29],
      [cx, foot - h * 0.26],
      [cx - w * 0.024, foot],
    ]);
  }
  const count = tree ? 6 : 4;
  for (let i = 0; i < count; i++) {
    const x = cx + (random(i * 7 + seed) - 0.5) * w * 0.43;
    const y = (tree ? 0.27 : 0.54) * h + (random(i * 7 + seed + 3) - 0.24) * h * (tree ? 0.25 : 0.13);
    const rx = w * (0.22 + random(i + seed + 31) * 0.05);
    const ry = h * (tree ? 0.23 : 0.29);
    const tone = g.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
    tone.addColorStop(0, i % 2 ? '#849872' : '#8d9c73');
    tone.addColorStop(1, i % 2 ? '#597651' : '#68815b');
    const points = Array.from({ length: 15 }, (_, j) => {
      const a = (j * Math.PI * 2) / 15;
      const n = 0.91 + random(seed + j * 11 + i * 2) * 0.14;
      return [x + Math.cos(a) * rx * n, y + Math.sin(a) * ry * n] as const;
    });
    g.fillStyle = tone;
    g.beginPath();
    for (const [j, p] of points.entries()) {
      const last = points[(j + 14) % 15]!;
      const after = points[(j + 1) % 15]!;
      if (!j) g.moveTo((last[0] + p[0]) / 2, (last[1] + p[1]) / 2);
      g.quadraticCurveTo(p[0], p[1], (p[0] + after[0]) / 2, (p[1] + after[1]) / 2);
    }
    g.fill();
  }
}

function pine(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.save();
  g.scale(w / 100, h / 130);
  softContact(g, 55, 111, 42, 11, '62');
  poly(g, '#867457', [
    [43, 109],
    [47, 70],
    [55, 70],
    [57, 109],
    [51, 112],
  ]);
  for (const [top, bottom, radius] of [
    [39, 100, 41],
    [24, 81, 32],
    [9, 60, 22],
  ] as const) {
    const green = g.createLinearGradient(16, top + 9, 75, bottom);
    green.addColorStop(0, '#8c9f6d');
    green.addColorStop(0.6, '#67845b');
    green.addColorStop(1, '#46634f');
    g.fillStyle = green;
    g.beginPath();
    g.moveTo(49, top);
    g.bezierCurveTo(48 - radius * 0.38, bottom - 24, 49 - radius, bottom - 15, 50 - radius, bottom - 6);
    g.quadraticCurveTo(40, bottom + 6, 51, bottom - 1);
    g.quadraticCurveTo(57, bottom + 6, 50 + radius, bottom - 9);
    g.bezierCurveTo(49 + radius * 0.78, bottom - 18, 50 + radius * 0.28, bottom - 34, 49, top);
    g.fill();
  }
  g.restore();
}

function islandFloor(g: CanvasRenderingContext2D, box: Rect, turf: HTMLCanvasElement, { shore, pond }: Terrain): void {
  g.translate(-box.x, -box.y);
  seaFloor(g, box);
  polygonPath(g, shore);
  g.lineJoin = 'round';
  // Several translucent, round strokes fade from offshore blue to the green of the shallows.
  for (let width = 180; width >= 36; width -= 8) {
    g.lineWidth = width;
    g.strokeStyle = '#a4cdbd19';
    g.stroke();
  }
  g.lineWidth = 23;
  g.strokeStyle = '#cbbc94';
  g.stroke();
  g.fillStyle = g.createPattern(turf, 'repeat')!;
  g.fill();
  g.save();
  g.clip();
  for (const [width, color] of [
    [70, '#c5bd8c'],
    [61, '#d9c89b'],
    [49, '#e1cfa5'],
    [16, '#d8c29b'],
  ] as const) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  g.restore();
  shoreDetails(g, shore);
  ell(g, pond.x, pond.y, pond.rx + 8, pond.ry + 7, '#a3aa82');
  ell(g, pond.x, pond.y, pond.rx, pond.ry, '#81a8a8');
  ell(g, pond.x - 8, pond.y - 4, pond.rx - 20, pond.ry - 12, '#8aafb0');
  for (const [dx, dy] of [
    [-67, -16],
    [59, -12],
    [25, 28],
    [-15, 6],
    [-50, 26],
  ]) {
    const x = pond.x + dx! * (pond.rx / 130);
    const y = pond.y + dy! * (pond.ry / 61);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 8, y - 2, x + 16, y);
    g.lineWidth = 1.3;
    g.strokeStyle = '#c3d2ca';
    g.stroke();
  }
}

export class Landscape {
  private readonly floor: HTMLCanvasElement;
  private winterFloor?: HTMLCanvasElement;
  private readonly terrace?: TerraceArt;
  private readonly coast: Rect;
  private readonly houseCaps: Phaser.GameObjects.Image[] = [];
  private readonly shopCap?: Phaser.GameObjects.Image;
  private readonly shopBox: Rect;
  private readonly surf: Surf;
  private readonly current: AWaterMotion | null;
  private readonly houses: Phaser.GameObjects.Image[] = [];
  private readonly houseShadows: Phaser.GameObjects.Image[] = [];
  private readonly shrubs: { prop: Shrub; image: Phaser.GameObjects.Image; wobble: number; charge: number }[] = [];

  private readonly images: Phaser.GameObjects.Image[] = [];
  private readonly textureKeys = [MEADOW_TEXTURE, 'turf-tone'];

  constructor(
    private readonly scene: Phaser.Scene,
    readonly terrain: Terrain,
    private winter = false,
  ) {
    this.floor = meadow(scene.textures);
    const { x, y, w, h } = villageMap.bounds;
    const margin = CAMERA_SEA_MARGIN;
    this.coast = { x: x - margin, y: y - margin, w: w + 2 * margin, h: h + 2 * margin };
    if (terrain.elevation) {
      const { blueprint } = terrain.elevation;
      this.terrace = makeTerraceArt(blueprint.heightAt, blueprint.canWalkEdge);
    }
    this.add('island-floor', this.coast, GROUND, (g) => this.drawFloor(g), 1);
    const grid = terrain.grid;
    this.surf = new Surf(
      scene,
      terrain.shore,
      GROUND + 0.75,
      grid ? (x, y) => grid.land.contains(x, y) || grid.river.contains(x, y) : undefined,
    );
    this.current = grid ? new AWaterMotion(scene, grid, GROUND + 1.25) : null;
    const variation = this.scene.textures.createCanvas('turf-tone', 128, 128)!;
    this.drawTurfShade(variation);
    for (const [x, y, w, h] of [
      [-940, 328, 530, 270],
      [-516, 695, 410, 210],
      [-206, 224, 500, 230],
      [36, 712, 405, 215],
      [279, 232, 420, 268],
      [520, 740, 510, 240],
      [1177, 310, 390, 205],
      [1450, 810, 310, 205],
      [288, -257, 510, 236],
      [522, 1104, 510, 202],
      [-509, 1111, 420, 208],
      [-1480, 833, 410, 275],
      [-1475, 461, 296, 350],
    ] as const) {
      this.images.push(
        scene.add
          .image(x, y, variation.key)
          .setOrigin(0.5)
          .setDepth(GROUND + 0.5)
          .setDisplaySize(w, h),
      );
    }
    const riverLeft = Math.floor(Math.min(...terrain.river.map(({ x }) => x))) - 17;
    const riverRight = Math.ceil(Math.max(...terrain.river.map(({ x }) => x))) + 17;
    const riverBox = { x: riverLeft, y, w: riverRight - riverLeft, h };
    if (!terrain.grid) this.add('stream', riverBox, GROUND + 1, (g) => water(g, riverBox, terrain), 1);
    const deck = BRIDGE_LANDING;
    if (grid) {
      const inset = 12;
      // Older rivers can flare inside the wider crossing. Keep both ends
      // resting on land, even when their visible edge isn't a single straight line.
      const banks = Array.from({ length: deck.h + 1 }, (_, offset) => riverEdges(terrain.river, deck.y + offset));
      const left = Math.min(...banks.map(([left]) => left));
      const right = Math.max(...banks.map(([, right]) => right));
      const x = deck.x - inset;
      const width = deck.w + inset * 2;
      const span = { left: left - x, right: right - x, width, depth: deck.h, inset };
      this.add('a-bridge-deck', { x, y: deck.y - inset, w: width, h: deck.h + inset * 3 }, GROUND + 2, (g) =>
        paintABridgeDeck(g, span),
      );
      this.add('a-bridge-north', { x, y: deck.y - 20, w: width, h: 32 }, deck.y, (g) =>
        paintABridgeRail(g, span, false),
      );
      this.add('a-bridge-south', { x, y: deck.y + deck.h - 15, w: width, h: 32 }, deck.y + deck.h + 8, (g) =>
        paintABridgeRail(g, span, true),
      );
    } else {
      this.add('bridge-deck', { ...deck, h: deck.h + 12 }, GROUND + 2, walkway);
      this.add('bridge-north', { x: deck.x, y: deck.y - 15, w: deck.w, h: 29 }, deck.y, railing);
      this.add('bridge-south', { x: deck.x, y: deck.y + deck.h - 1, w: deck.w, h: 29 }, deck.y + deck.h + 10, railing);
    }

    this.add('snake-hut', HUT_ART, HUT_FOOTPRINT.y + HUT_FOOTPRINT.h, paintSnakeHut);

    this.add('harbor', HARBOR_ART, HARBOR.y - 10, (g) => {
      // A wooden pier from the beach out over the sea, and a little boat tied at its end.
      const plank = '#d8a96b';
      const edge = '#8a5f3c';
      // water shadow under the deck and the boat
      g.fillStyle = '#2f6f8a33';
      g.fillRect(16, 84, 182, 10);
      g.beginPath();
      g.ellipse(50, 118, 48, 11, 0, 0, Math.PI * 2);
      g.fill();
      // posts standing in the water
      g.fillStyle = edge;
      for (const x of [24, 78, 132, 186]) g.fillRect(x, 62, 7, 34);
      // deck
      g.fillStyle = edge;
      g.beginPath();
      g.roundRect(14, 50, 190, 36, 5);
      g.fill();
      g.fillStyle = plank;
      for (let x = 18; x < 200; x += 15) {
        g.beginPath();
        g.roundRect(x, 52, 13, 30, 2);
        g.fill();
      }
      g.fillStyle = '#efc98f';
      for (let x = 18; x < 200; x += 15) g.fillRect(x + 2, 54, 9, 3);
      // bollards with rope
      for (const x of [24, 186]) {
        g.fillStyle = '#6f4b30';
        g.beginPath();
        g.roundRect(x - 1, 36, 10, 20, 3);
        g.fill();
        g.fillStyle = '#f0e2bf';
        g.fillRect(x - 2, 44, 12, 3);
      }
      // boat: white hull, red stripe, wooden seat
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(8, 100);
      g.quadraticCurveTo(50, 90, 96, 100);
      g.lineTo(84, 122);
      g.quadraticCurveTo(50, 132, 20, 122);
      g.closePath();
      g.fill();
      g.fillStyle = '#e0584a';
      g.fillRect(14, 106, 78, 5);
      g.fillStyle = '#b98455';
      g.fillRect(34, 98, 32, 5);
      g.strokeStyle = '#f0e2bf';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(26, 46);
      g.quadraticCurveTo(22, 80, 30, 100);
      g.stroke();
      // signpost on the beach end, its flag pointing out to sea
      g.fillStyle = '#6f4b30';
      g.fillRect(200, 6, 6, 52);
      g.fillStyle = '#fff4d6';
      g.beginPath();
      g.moveTo(206, 10);
      g.lineTo(172, 10);
      g.lineTo(164, 20);
      g.lineTo(172, 30);
      g.lineTo(206, 30);
      g.closePath();
      g.fill();
      g.fillStyle = '#3f8fb0';
      g.beginPath();
      g.moveTo(178, 16);
      g.lineTo(196, 16);
      g.lineTo(192, 24);
      g.lineTo(181, 24);
      g.closePath();
      g.fill();
    });

    for (const [i, { x: tx, y: ty, r, kind }] of terrain.roots.entries()) {
      if (grid) {
        const portrait = kind === 'palm' ? 'palm' : ty < -85 && i % 3 !== 0 ? 'pine' : 'meadow';
        const w = portrait === 'palm' ? Math.max(118, r * 4.22) : r * 4.45;
        const h = portrait === 'palm' ? Math.max(160, r * 5.6) : r * (portrait === 'pine' ? 5.95 : 5.37);
        const foot = portrait === 'palm' ? 0.85 : 0.84;
        this.add(
          `a-${portrait}-${i}`,
          { x: tx - w / 2, y: ty - h * foot, w: Math.round(w), h: Math.round(h) },
          ty + r * 0.19,
          (g, sw, sh) =>
            portrait === 'palm'
              ? paintAPalm(g, sw, sh, 31 + i * 91)
              : paintATree(g, sw, sh, portrait, 29 + i * 37, false, foot),
        );
        continue;
      }
      const w = r * 3.6;
      const h = r * 4.3;
      this.add(
        `birch-${i}`,
        { x: tx - w / 2, y: ty + r * 0.33 - h * 0.84, w: Math.round(w), h: Math.round(h) },
        ty + r * 0.5,
        (g, sw, sh) => (ty < -85 && i % 3 !== 0 ? pine(g, sw, sh) : foliage(g, sw, sh, true, 29 + i * 2)),
      );
    }
    for (const [i, shrub] of terrain.shrubs.entries()) {
      const w = Math.round(shrub.rx * 2.32);
      const h = Math.round(shrub.ry * 3.34);
      const anchor = 0.84;
      const image = this.add(
        shrub.name,
        { x: shrub.x - w / 2, y: shrub.y - h * anchor, w, h },
        shrub.y + shrub.ry * 0.62,
        (g, sw, sh) => (grid ? paintAShrub(g, sw, sh, 73 + i * 2) : foliage(g, sw, sh, false, 73 + i * 2)),
      )
        .setOrigin(0.5, anchor)
        .setPosition(shrub.x, shrub.y);
      this.shrubs.push({ prop: shrub, image, charge: 0, wobble: 0 });
    }

    const footprint = villageMap.blocks[3]!;
    // In A, align the shared facade's 25–166 span and foundation to the
    // existing blocked lot, independently of the roof overhang and threshold.
    const shopWidth = (footprint.w * 190) / (166 - 25);
    const shop = grid
      ? {
          x: footprint.x - (shopWidth * 25) / 190,
          y: footprint.y + footprint.h - (162 * 135) / 150,
          w: shopWidth,
          h: 162,
        }
      : { x: footprint.x - 14, y: footprint.y - 57, w: footprint.w + 28, h: 162 };
    this.shopBox = shop;
    const shopDoor = (villageMap.places.shop!.x - shop.x) / shop.w;
    if (grid) this.add('village-shop-shadow', shop, -9987, paintAHouseShadow);
    this.add('village-shop', shop, footprint.y + footprint.h + 1, (g, w, h) =>
      grid ? paintAShop(g, w, h, ROOFS.blue, shopDoor) : building(g, w, h, shopDoor, 'blue', true),
    );
    if (grid) {
      this.shopCap = this.add('snow-shop-roof', shop, footprint.y + footprint.h + 1.01, paintARoofSnow);
      this.shopCap.setVisible(this.winter);
    }
    const exteriorBox = (position: Point): Rect => {
      const box = houseBox(position);
      if (!grid) return box;
      const h = Math.round(box.h * 1.09);
      return { ...box, y: box.y + box.h - h, h };
    };
    const homeBox = exteriorBox(villageMap.homes[0]!.door);
    for (const roof of Object.keys(ROOFS) as Roof[]) {
      this.texture(roofKey(roof), homeBox, (g, w, h) =>
        grid ? paintAHouse(g, w, h, ROOFS[roof]) : building(g, w, h, 0.68, roof, false),
      );
    }
    if (grid) {
      this.texture('a-house-shadow', homeBox, paintAHouseShadow);
      this.texture('snow-home-roof', homeBox, paintARoofSnow);
    }
    for (const { slot, door } of villageMap.homes) {
      const box = houseBox(door);
      const image = scene.add
        .image(box.x, box.y, roofKey(roofing(slot)))
        .setOrigin(0)
        .setDepth(door.y - 9)
        .setDisplaySize(box.w, box.h)
        .setVisible(false);
      if (grid) {
        const cap = scene.add
          .image(box.x, box.y, 'snow-home-roof')
          .setOrigin(0)
          .setDepth(door.y - 8.99)
          .setDisplaySize(box.w, box.h)
          .setVisible(false);
        this.houseCaps[slot] = cap;
        this.images.push(cap);
        const shadow = scene.add
          .image(box.x, box.y, 'a-house-shadow')
          .setOrigin(0)
          .setDepth(-9987)
          .setDisplaySize(box.w, box.h)
          .setVisible(false);
        this.houseShadows[slot] = shadow;
        this.images.push(shadow);
      }
      this.houses[slot] = image;
      this.images.push(image);
    }
  }

  private drawFloor(g: CanvasRenderingContext2D): void {
    if (this.terrain.grid) {
      const { grid, elevation } = this.terrain;
      paintGridIsland(g, this.coast, grid, this.winter);
      if (elevation && this.terrace) {
        g.save();
        g.translate(-this.coast.x, -this.coast.y);
        traceGrid(g, grid.land);
        g.clip('evenodd');
        g.save();
        for (const water of [grid.river, grid.pond]) {
          traceGrid(g, water);
          g.rect(this.coast.x, this.coast.y, this.coast.w, this.coast.h);
          g.clip('evenodd');
        }
        paintTerraces(g, this.terrace, this.winter);
        paintTerraceLinks(g, elevation.blueprint.ramps, 'ramp', this.winter);
        g.restore();
        traceGrid(g, grid.river);
        g.clip('evenodd');
        paintTerraceLinks(g, elevation.blueprint.waterfalls, 'waterfall', this.winter);
        g.restore();
      }
    } else {
      if (this.winter && !this.winterFloor) {
        const sheet = document.createElement('canvas');
        sheet.width = sheet.height = TILE;
        paintASurface(sheet.getContext('2d')!, 'grass', TILE, TILE, true);
        this.winterFloor = sheet;
      }
      g.save();
      islandFloor(g, this.coast, (this.winter && this.winterFloor) || this.floor, this.terrain);
      g.restore();
    }
  }

  private drawTurfShade(texture: Phaser.Textures.CanvasTexture): void {
    const turf = texture.getContext();
    turf.clearRect(0, 0, 128, 128);
    const shade = turf.createRadialGradient(64, 64, 10, 64, 64, 64);
    shade.addColorStop(0, this.winter ? '#7393a51e' : '#697d4d24');
    shade.addColorStop(1, '#697d4d00');
    turf.fillStyle = shade;
    turf.fillRect(0, 0, 128, 128);
    texture.refresh();
  }

  setWinter(winter: boolean): void {
    if (winter === this.winter) return;
    this.winter = winter;
    const texture = this.scene.textures.get('island-floor') as Phaser.Textures.CanvasTexture;
    const g = texture.getContext();
    g.clearRect(0, 0, texture.width, texture.height);
    this.drawFloor(g);
    texture.refresh();
    this.drawTurfShade(this.scene.textures.get('turf-tone') as Phaser.Textures.CanvasTexture);
    this.shopCap?.setVisible(winter);
  }

  /** The painted building and its entrance, not the empty grass around its shadow. */
  shopHit(point: Point): boolean {
    const door = villageMap.places.shop!;
    if (Math.abs(point.x - door.x) < 25 && Math.abs(point.y - door.y) < 27) return true;
    const { x, y, w, h } = this.shopBox;
    const nx = (point.x - x) / w;
    const ny = (point.y - y) / h;
    // Shrink the top of the hit region with the sides of the pitched roof.
    const inset = ny < 0.47 ? 0.06 + ((0.47 - ny) / 0.32) * 0.18 : 0.12;
    return ny >= 0.15 && ny <= 0.91 && nx >= inset && nx <= 1 - inset;
  }

  destroy(): void {
    this.surf.destroy();
    this.current?.destroy();
    for (const image of this.images) image.destroy();
    for (const key of this.textureKeys) this.scene.textures.remove(key);
  }

  tide(time: number, view: Rect, quiet: boolean): void {
    this.surf.paint(time, view, quiet);
    this.current?.paint(time, view, quiet);
  }

  rustle(actors: Point[], dt: number, quiet: boolean): void {
    for (const item of this.shrubs) {
      const contact = actors.find(({ x, y }) => shrubContact(item.prop, x, y) < 1);
      const wind = contact ? Math.sign(item.prop.x - contact.x || 1) * 0.095 : 0;
      item.wobble += (wind - item.wobble) * Math.min(1, 12 * dt);
      item.charge = contact ? item.charge + dt * 16 : item.charge * Math.max(0, 1 - dt * 9);
      item.image.setRotation(quiet ? 0 : item.wobble + Math.abs(item.wobble) * Math.sin(item.charge) * 0.27);
    }
  }

  visibleHomes(): number[] {
    return this.houses.flatMap((image, slot) => (image.visible ? [slot] : []));
  }

  setHouse(slot: number, visible: boolean, selection: string | undefined, alpha: number): void {
    const roof =
      selection && selection !== 'original' && Object.hasOwn(ROOFS, selection) ? (selection as Roof) : roofing(slot);
    const image = this.houses[slot];
    const key = roofKey(roof);
    if (image && image.texture.key !== key) image.setTexture(key);
    image?.setVisible(visible).setAlpha(alpha);
    this.houseShadows[slot]?.setVisible(visible).setAlpha(alpha);
    this.houseCaps[slot]?.setVisible(visible && this.winter).setAlpha(alpha);
  }

  private texture(
    key: string,
    box: Rect,
    draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
    scale = DENSITY,
  ) {
    this.textureKeys.push(key);
    const t = this.scene.textures.createCanvas(key, box.w * scale, box.h * scale)!;
    const g = t.getContext();
    g.scale(scale, scale);
    draw(g, box.w, box.h);
    t.refresh();
  }

  private add(
    key: string,
    box: Rect,
    depth: number,
    draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
    scale = DENSITY,
  ) {
    this.texture(key, box, draw, scale);
    const image = this.scene.add.image(box.x, box.y, key).setOrigin(0).setDepth(depth).setDisplaySize(box.w, box.h);
    this.images.push(image);
    return image;
  }

  /** The exact roof texture used in the shared village, not a symbolic swatch. */
  housePreview(canvas: HTMLCanvasElement, slot: number, selection: string): void {
    const roof = selection !== 'original' && Object.hasOwn(ROOFS, selection) ? (selection as Roof) : roofing(slot);
    const image = this.scene.textures.get(roofKey(roof)).getSourceImage() as HTMLCanvasElement;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min((canvas.width * 0.84) / image.width, (canvas.height * 0.94) / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    g.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) * 0.42, w, h);
  }
}

/** A mossy log hut with a snake sign over the door, in the 148x124 HUT_ART box (door sill at y=122). */
function paintSnakeHut(g: CanvasRenderingContext2D): void {
  g.fillStyle = 'rgba(40, 52, 30, 0.22)';
  g.beginPath();
  g.ellipse(74, 114, 66, 10, 0, 0, Math.PI * 2);
  g.fill();
  // Log walls.
  g.fillStyle = '#7d5130';
  g.beginPath();
  g.roundRect(22, 56, 104, 58, 6);
  g.fill();
  for (let y = 60; y < 112; y += 10) {
    g.fillStyle = '#a06c3f';
    g.beginPath();
    g.roundRect(24, y, 100, 7, 3.5);
    g.fill();
    g.fillStyle = '#c38a52';
    for (const x of [19, 123]) {
      g.beginPath();
      g.arc(x + 3, y + 3.5, 4.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Mossy roof.
  g.fillStyle = '#41662f';
  g.beginPath();
  g.moveTo(6, 66);
  g.quadraticCurveTo(40, 26, 74, 10);
  g.quadraticCurveTo(108, 26, 142, 66);
  g.quadraticCurveTo(74, 56, 6, 66);
  g.fill();
  g.fillStyle = '#6a9a45';
  g.beginPath();
  g.moveTo(14, 60);
  g.quadraticCurveTo(44, 30, 74, 16);
  g.quadraticCurveTo(104, 30, 134, 60);
  g.quadraticCurveTo(74, 50, 14, 60);
  g.fill();
  g.fillStyle = '#8cbf5a';
  for (const [x, y] of [
    [42, 42],
    [70, 26],
    [98, 40],
    [58, 48],
    [112, 52],
  ] as const) {
    g.beginPath();
    g.arc(x, y, 3.2, 0, Math.PI * 2);
    g.fill();
  }
  // Arched door, dark inside.
  g.fillStyle = '#5c3a20';
  g.beginPath();
  g.roundRect(57, 76, 34, 40, [17, 17, 2, 2]);
  g.fill();
  g.fillStyle = '#25170d';
  g.beginPath();
  g.roundRect(61, 80, 26, 36, [13, 13, 1, 1]);
  g.fill();
  // Round window with a faint lantern.
  g.fillStyle = '#5c3a20';
  g.beginPath();
  g.arc(106, 84, 9, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f3c46b';
  g.beginPath();
  g.arc(106, 84, 6, 0, Math.PI * 2);
  g.fill();
  // Sign with a coiled green snake.
  g.fillStyle = '#d9b07a';
  g.strokeStyle = '#7d5130';
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(74, 64, 15, 9, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = '#4f8f3a';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(64, 66);
  g.bezierCurveTo(68, 58, 72, 72, 76, 64);
  g.bezierCurveTo(79, 58, 82, 62, 84, 62);
  g.stroke();
  g.fillStyle = '#1e2a1a';
  g.beginPath();
  g.arc(84, 61.5, 1, 0, Math.PI * 2);
  g.fill();
}
