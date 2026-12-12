import type Phaser from 'phaser';
import type { Season } from '../../shared/seasons';
import { A_STAMPS, paintAProp } from './a-furniture';
import { paintATree } from './a-trees';

// Painted-looking vector stamps: all art is drawn on a supersampled alpha canvas and keyed to a grid foot point.
const W = 128;
export const STAMP_FOOT = 104 / W;

function ellipse(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string | CanvasGradient,
): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

function shape(g: CanvasRenderingContext2D, color: string, ...points: [number, number][]): void {
  g.fillStyle = color;
  g.beginPath();
  points.forEach(([x, y], i) => {
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.closePath();
  g.fill();
}

function shadow(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.save();
  g.translate(x, y);
  g.scale(1, h / w);
  const soft = g.createRadialGradient(0, 0, 0, 0, 0, w);
  soft.addColorStop(0, '#52632f64');
  soft.addColorStop(0.6, '#6b763c42');
  soft.addColorStop(1, '#6b763c00');
  ellipse(g, 0, 0, w, w, soft);
  g.restore();
}

function tree(g: CanvasRenderingContext2D, kind: string, ready: boolean): void {
  const apple = kind === 'apple';
  shadow(g, 67, 103, 32, 9);
  const bark = g.createLinearGradient(48, 93, 76, 93);
  bark.addColorStop(0, '#bd8243');
  bark.addColorStop(1, '#885837');
  g.fillStyle = bark;
  g.beginPath();
  g.moveTo(50, 104);
  g.quadraticCurveTo(58, 98, 58, 84);
  g.quadraticCurveTo(53, 76, 47, 67);
  g.lineTo(54, 65);
  g.lineTo(63, 77);
  g.quadraticCurveTo(70, 75, 75, 65);
  g.lineTo(80, 70);
  g.quadraticCurveTo(69, 82, 70, 91);
  g.quadraticCurveTo(69, 101, 76, 104);
  g.quadraticCurveTo(66, 107, 61, 104);
  g.quadraticCurveTo(53, 108, 50, 104);
  g.fill();
  const leaf = (x: number, y: number, rx: number, ry: number, light: string, shade: string) => {
    const gradient = g.createLinearGradient(x - rx * 0.55, y - ry, x + rx * 0.3, y + ry);
    gradient.addColorStop(0, light);
    gradient.addColorStop(1, shade);
    ellipse(g, x, y, rx, ry, gradient);
  };
  const green = apple ? '#829568' : '#8d9b70';
  const dark = apple ? '#526d4b' : '#65794e';
  leaf(63, 57, 40, 27, green, '#4e6a50');
  leaf(39, 56, 23, 21, '#899968', dark);
  leaf(85, 53, 24, 23, green, dark);
  leaf(62, 38, 28, 29, '#a1a77b', dark);
  leaf(49, 48, 24, 23, apple ? '#929d70' : '#a5ab7d', '#6a8056');
  leaf(80, 31, 18, 19, '#a0a674', '#798b5d');
  leaf(65, 64, 23, 19, '#819464', dark);
  leaf(84, 56, 20, 18, '#8d9a67', dark);
  if (!ready) return;
  for (const [x, y, r] of [
    [41, 54, 7],
    [66, 35, 6],
    [87, 58, 6.5],
  ] as const) {
    ellipse(g, x + 1, y + 3, r + 1, r, '#47662d55');
    const pigment = g.createLinearGradient(x - r, y - r, x + r, y + r);
    pigment.addColorStop(0, apple ? '#d6795c' : '#e6af61');
    pigment.addColorStop(1, apple ? '#ad5443' : '#c4894b');
    ellipse(g, x, y, r, r * 0.93, pigment);
    ellipse(g, x - r * 0.26, y - r * 0.25, 2.1, 1.7, '#efd3a48c');
    leaf(x + 2, y - r, 3.9, 2.3, '#6e9f35', '#3f7130');
  }
}

function smallTree(g: CanvasRenderingContext2D): void {
  shadow(g, 65, 103, 13, 4.5);
  g.lineWidth = 2.8;
  g.lineCap = 'round';
  g.strokeStyle = '#7d6738';
  g.beginPath();
  g.moveTo(64, 103);
  g.quadraticCurveTo(64, 93, 65, 80);
  g.stroke();
  ellipse(g, 58, 88, 8, 4.6, '#719635');
  ellipse(g, 71, 82, 8.2, 5.2, '#92ad42');
  ellipse(g, 64, 75, 6.3, 5.3, '#a0b74b');
}

function bench(g: CanvasRenderingContext2D): void {
  shadow(g, 65, 104, 28, 6.3);
  shape(g, '#85562f', [44, 89], [49, 90], [49, 101], [44, 100]);
  shape(g, '#8e5e34', [77, 94], [82, 94], [82, 105], [77, 106]);
  shape(g, '#a56b39', [82, 94], [85, 92], [85, 102], [82, 105]);
  shape(g, '#a56b39', [51, 76], [54, 70], [54, 92], [50, 96]);
  shape(g, '#845632', [84, 81], [88, 78], [85, 98], [81, 102]);
  shape(g, '#c68850', [50, 78], [86, 83], [84, 92], [48, 87]);
  shape(g, '#dda76a', [51, 72], [87, 77], [86, 84], [50, 79]);
  shape(g, '#c89153', [43, 93], [80, 98], [80, 101], [43, 96]);
  shape(g, '#e8b776', [51, 85], [86, 90], [80, 98], [43, 93]);
  g.strokeStyle = '#ac773f77';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(47, 89.5);
  g.lineTo(84, 94.5);
  g.stroke();
}

function mat(g: CanvasRenderingContext2D): void {
  shadow(g, 64, 104, 25, 5.8);
  g.save();
  g.translate(49, 93);
  g.transform(1, 0.13, -0.37, 0.68, 0, 0);
  g.beginPath();
  g.roundRect(0, 0, 39, 28, 2);
  g.clip();
  g.fillStyle = '#ffdfaf';
  g.fillRect(0, 0, 39, 28);
  for (let i = 0; i < 40; i += 10) {
    g.fillStyle = '#b86446a8';
    g.fillRect(i, 0, 5, 28);
  }
  for (let i = 0; i < 30; i += 10) g.fillRect(0, i, 39, 5);
  g.strokeStyle = '#a05f42';
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();
}

function flowers(g: CanvasRenderingContext2D): void {
  shadow(g, 65, 103, 24, 7);
  ellipse(g, 64, 102, 18, 6, '#957954');
  ellipse(g, 64, 100, 17, 5, '#7f6a4d');
  for (const [x, y, color] of [
    [54, 87, '#f5ddb0'],
    [70, 82, '#df947e'],
    [75, 93, '#efb588'],
    [61, 94, '#f9e8c5'],
  ] as const) {
    g.strokeStyle = '#4e6e46';
    g.lineWidth = 1.9;
    g.beginPath();
    g.moveTo(x + 2, 101);
    g.quadraticCurveTo(x, y + 8, x, y);
    g.stroke();
    ellipse(g, x - 2, y + 7, 3.2, 1.7, '#82934e');
    ellipse(g, x + 3, y + 10, 3.3, 2, '#6d8a54');
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      ellipse(g, x + Math.cos(a) * 3, y + Math.sin(a) * 2.7, 2.5, 2.5, color);
    }
    ellipse(g, x, y, 1.9, 1.7, '#b88945');
  }
}

function fence(g: CanvasRenderingContext2D): void {
  shadow(g, 64, 104, 25, 6);
  for (const y of [83, 93]) {
    g.fillStyle = '#9c7350';
    g.fillRect(42, y, 44, 5);
    g.fillStyle = '#c9a079';
    g.fillRect(42, y, 44, 1.6);
  }
  for (const x of [46, 68, 81]) {
    shape(g, '#8a674b', [x - 3, 104], [x - 3, 80], [x, 76], [x + 4, 80], [x + 4, 103]);
    shape(g, '#bf9971', [x - 3, 104], [x - 3, 80], [x, 76], [x + 1, 80], [x + 1, 104]);
    ellipse(g, x, 88, 0.8, 0.8, '#785743');
  }
}

function lantern(g: CanvasRenderingContext2D): void {
  shadow(g, 64, 104, 15, 6);
  ellipse(g, 64, 103, 8, 3, '#535c50');
  g.fillStyle = '#525e53';
  g.fillRect(62, 80, 4.5, 24);
  g.fillStyle = '#899285';
  g.fillRect(62, 84, 1.4, 17);
  shape(g, '#41564c', [54, 67], [74, 67], [71, 84], [57, 84]);
  const amber = g.createLinearGradient(0, 68, 0, 82);
  amber.addColorStop(0, '#fae4b0');
  amber.addColorStop(1, '#d29c55');
  g.fillStyle = amber;
  g.fillRect(57.5, 69, 5, 12);
  g.fillRect(64.5, 69, 5, 12);
  shape(g, '#607967', [52, 68], [55, 65], [64, 60], [72, 65], [76, 68]);
  ellipse(g, 64, 60.5, 2.3, 2.2, '#557062');
}

/** A red roadside postbox: a rounded cap, deep letter slot and enamel hatch. */
function mailbox(g: CanvasRenderingContext2D): void {
  shadow(g, 65, 105, 19, 7);
  ellipse(g, 64, 102, 11.5, 4, '#73493d');
  const side = g.createLinearGradient(50, 65, 79, 100);
  side.addColorStop(0, '#aa5141');
  side.addColorStop(1, '#7b3931');
  g.fillStyle = side;
  g.beginPath();
  g.roundRect(51, 64, 28, 39, [7, 10, 4, 4]);
  g.fill();
  const enamel = g.createLinearGradient(51, 63, 67, 102);
  enamel.addColorStop(0, '#e48a6c');
  enamel.addColorStop(0.42, '#c7634f');
  enamel.addColorStop(1, '#a44d40');
  g.fillStyle = enamel;
  g.beginPath();
  g.roundRect(49, 64, 23, 38, [7, 7, 3, 3]);
  g.fill();
  ellipse(g, 62.5, 65.5, 14.5, 5.5, '#e18b6f');
  ellipse(g, 59, 63, 8, 1.5, '#efaa86');
  g.fillStyle = '#f1cb9d';
  g.fillRect(53, 74, 15.5, 5.5);
  g.fillStyle = '#49342b';
  g.fillRect(54, 75.5, 13.5, 2.4);
  g.strokeStyle = '#803d35';
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(53, 85, 15, 13, 2);
  g.stroke();
  ellipse(g, 65, 91, 1.4, 1.4, '#f2cc95');
  g.strokeStyle = '#e08365';
  g.beginPath();
  g.moveTo(51.5, 82);
  g.lineTo(51.5, 96);
  g.stroke();
}

/** A small red mailbox on a slender post, keeping the original ground anchor. */
export function curbMailbox(g: CanvasRenderingContext2D): void {
  ellipse(g, 66, 104, 10, 2.8, '#55653735');
  g.fillStyle = '#80644b';
  g.beginPath();
  g.roundRect(64, 79, 3.5, 25, 1.6);
  g.fill();

  // A softly domed lid and a darker face, like the shallow planes on the roof.
  g.fillStyle = '#ae5347';
  g.beginPath();
  g.moveTo(51, 82);
  g.lineTo(51, 73);
  g.quadraticCurveTo(51, 65, 59, 64);
  g.lineTo(75, 64);
  g.quadraticCurveTo(81, 64, 81, 71);
  g.lineTo(81, 79);
  g.quadraticCurveTo(81, 82, 77, 82);
  g.closePath();
  g.fill();
  g.fillStyle = '#cb6758';
  g.beginPath();
  g.moveTo(52, 72);
  g.quadraticCurveTo(53, 65, 60, 65);
  g.lineTo(74, 65);
  g.quadraticCurveTo(79, 65, 80, 71);
  g.lineTo(65, 74);
  g.closePath();
  g.fill();
  g.fillStyle = '#973f36';
  g.beginPath();
  g.moveTo(52, 81);
  g.lineTo(52, 73);
  g.quadraticCurveTo(52, 67, 58.5, 67);
  g.quadraticCurveTo(65, 67, 65, 73);
  g.lineTo(65, 81);
  g.closePath();
  g.fill();
  g.fillStyle = '#edd1aa';
  g.fillRect(55, 73.5, 7, 1.8);
  g.fillStyle = '#a0483e';
  g.beginPath();
  g.roundRect(76, 63, 2, 13, 1);
  g.roundRect(75.9, 62, 5, 3, 1);
  g.fill();
}

export function buildGridArt(textures: Phaser.Textures.TextureManager): void {
  for (const name of [
    'apple',
    'apple-bare',
    'orange',
    'orange-bare',
    'sapling',
    'bench',
    'mat',
    'flowers',
    'fence',
    'lantern',
    'mailbox',
  ]) {
    const t = textures.createCanvas(`grid-${name}`, W * 2, W * 2)!;
    const g = t.getContext();
    g.scale(2, 2);
    if (name === 'bench') bench(g);
    else if (name === 'mat') mat(g);
    else if (name === 'flowers') flowers(g);
    else if (name === 'fence') fence(g);
    else if (name === 'lantern') lantern(g);
    else if (name === 'mailbox') mailbox(g);
    else if (name === 'sapling') smallTree(g);
    else tree(g, name.split('-')[0]!, !name.endsWith('-bare'));
    t.refresh();
  }
  for (const name of A_STAMPS) {
    const tile = textures.createCanvas(`a-grid-${name}`, W * 2, W * 2)!;
    const g = tile.getContext();
    g.scale(2, 2);
    if (name === 'mailbox') curbMailbox(g);
    else paintAProp(g, name);
    tile.refresh();
  }
}

export function buildATreeArt(textures: Phaser.Textures.TextureManager, season: Season): void {
  if (textures.exists(`a-grid-apple-${season}`)) return;
  for (const kind of ['apple', 'orange'] as const) {
    for (const ready of [true, false]) {
      const tile = textures.createCanvas(`a-grid-${kind}${ready ? '' : '-bare'}-${season}`, W * 2, W * 2)!;
      paintATree(tile.getContext(), W * 2, W * 2, kind, kind === 'apple' ? 971 : 1673, ready, STAMP_FOOT, season);
      tile.refresh();
    }
  }
}
