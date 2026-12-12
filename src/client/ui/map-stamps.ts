import type { Game } from '../app';
import { houseRoof, houseShape, paintAHouse, paintAShop, ROOFS } from '../render/a-house';
import { paintAPalm } from '../render/a-palm';
import { paintATree } from '../render/a-trees';
import { dab, daisy } from '../render/meadow';

type Ink = CanvasRenderingContext2D;

const trees = new Map<string, 'pine' | 'meadow' | 'apple' | 'orange'>([
  ['north', 'pine'],
  ['climb', 'meadow'],
  ['trail', 'apple'],
  ['orange', 'orange'],
  ['apple-bare', 'apple'],
  ['orange-bare', 'orange'],
]);

// Cache by the rendered facade, never by resident or village.
const stamps = new Map<string, HTMLCanvasElement>();
export function houseStamp(game: Game, slot: number) {
  const choice = game.homeStyleAt(slot);
  const roof = slot === game.slot ? game.state.roof : game.worldState?.homes.find((h) => h.slot === slot)?.roof;
  return stamp('home', houseRoof(slot, roof, choice), houseShape(choice, slot));
}
export function stamp(
  place: string,
  roof: keyof typeof ROOFS = 'original',
  style: ReturnType<typeof houseShape> = 'gable',
): HTMLCanvasElement {
  const key = place === 'home' ? `home-${roof}-${style}` : place;
  const cached = stamps.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d')!;
  c.scale(2, 2);
  c.translate(24, 24);
  const tree = trees.get(place);
  if (place === 'farm') {
    dab(c, 0, 8, 22, 8, '#709755');
    for (const x of [-12, 0, 12]) {
      const y = x ? 2 : -6;
      dab(c, x, y + 4, 4, 10, '#4c8454', 0.32);
      daisy(c, x, y - 4, 8, x === 12 ? '#ff9676' : '#fff1ab');
    }
  } else if (place === 'south') {
    dab(c, 0, 14, 21, 6, '#f8d99b');
    c.translate(-21, -23);
    paintAPalm(c, 42, 46, 7);
  } else if (place === 'home' || place === 'hut' || place === 'shop') {
    dab(c, 0, 16, 22, 4, '#36534345');
    c.translate(-24, -22);
    if (place === 'shop') paintAShop(c, 48, 42, ROOFS.blue, 0.36);
    else paintAHouse(c, 48, 42, ROOFS[roof], place === 'home' ? style : 'shed');
  } else if (tree) {
    c.translate(-24, -24);
    paintATree(c, 48, 52, tree, 9, place === 'trail' || place === 'orange');
  } else if (place === 'pond' || place === 'plaza') {
    if (place === 'plaza') dab(c, 0, 7, 23, 12, '#9b7556');
    dab(c, 0, 4, 23, 12, '#d5f8e4');
    dab(c, 0, 5, 21, 10, '#439ba9');
    if (place === 'plaza') {
      dab(c, 0, -1, 5, 11, '#fff7dc');
      for (const s of [-1, 1]) dab(c, s * 6, -10, 10, 3, '#479aa6', 0.41 * s);
    } else {
      dab(c, 7, 3, 11, 6, '#47875a');
      daisy(c, 7, -3, 8, '#ffe8bf');
    }
  } else if (place === 'west' || place === 'harbor') {
    dab(c, 0, 12, 21, 6, place === 'harbor' ? '#78c2c8' : '#edc588');
    c.lineJoin = 'round';
    c.lineWidth = 2;
    if (place === 'harbor') {
      c.fillStyle = '#a45b3b';
      c.fillRect(-1, -19, 3, 29);
      shape(c, 'M-19 5H20L12 14H-12Z', '#bb6443', '#7c4433');
      shape(c, 'M-3 -16V1H-16Z', '#ffca53', '#c97938');
      shape(c, 'M4 -10L17 1H4Z', '#fcf5da', '#a15a3b');
    } else {
      shape(
        c,
        'M-5 12L-19 -4Q-20 -12 -11 -10Q-9 -17 -3 -14Q2 -19 8 -12Q16 -13 16 -7Q23 -3 14 3L6 12Z',
        '#ffe4bc',
        '#b66755',
      );
      for (const s of [-1, 0, 1]) dab(c, s * 5, 0, 1.45, 9, '#ef9b71', s * 0.45);
    }
  }
  stamps.set(key, canvas);
  return canvas;
}

function shape(c: Ink, path: string, fill: string, stroke: string) {
  const d = new Path2D(path);
  c.fillStyle = fill;
  c.strokeStyle = stroke;
  c.fill(d);
  c.stroke(d);
}
