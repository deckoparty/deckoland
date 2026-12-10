type Tree = 'meadow' | 'pine' | 'apple' | 'orange';

const tones: Record<Tree, readonly [string, string, string]> = {
  meadow: ['#658d55', '#7b9e60', '#9aaf70'],
  pine: ['#557c64', '#648b6e', '#81a184'],
  apple: ['#698854', '#84a065', '#a0b675'],
  orange: ['#618551', '#76965d', '#91aa6d'],
};

function oval(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  g.fill();
}

function wood(g: CanvasRenderingContext2D, bend: number): void {
  oval(g, 67, 105, 28, 5, '#52613725');
  g.fillStyle = '#927352';
  g.beginPath();
  g.moveTo(49, 104);
  g.quadraticCurveTo(58, 102, 59, 94);
  g.quadraticCurveTo(60, 84, 57 + bend, 76);
  g.lineTo(54 + bend, 68);
  g.lineTo(70 + bend, 71);
  g.quadraticCurveTo(67, 91, 70, 99);
  g.quadraticCurveTo(73, 102, 79, 104);
  g.quadraticCurveTo(70, 106, 64, 104);
  g.quadraticCurveTo(57, 106, 49, 104);
  g.fill();
  g.strokeStyle = '#b49870';
  g.lineCap = 'round';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(60, 100);
  g.quadraticCurveTo(63, 92, 62, 86);
  g.stroke();
}

function broadleaf(g: CanvasRenderingContext2D, kind: Tree, shift: number): void {
  const [dark, mid, light] = tones[kind];
  const high = kind === 'meadow' ? 0 : kind === 'apple' ? 5 : 2.8;
  g.translate(shift, 0);
  const path = new Path2D();
  path.moveTo(26, 73);
  path.bezierCurveTo(10, 69, 13, 47, 24, 40);
  path.bezierCurveTo(23, 25, 37, 16 + high, 48, 20 + high);
  path.bezierCurveTo(59, 9 + high, 78, 13 + high, 84, 23 + high);
  path.bezierCurveTo(99, 19, 109, 33, 108, 46);
  path.bezierCurveTo(120, 52, 117, 69, 108, 75);
  path.bezierCurveTo(101, 84, 86, 79, 81, 82);
  path.bezierCurveTo(74, 89, 54, 88, 48, 81);
  path.bezierCurveTo(37, 84, 29, 80, 26, 73);
  path.closePath();
  g.fillStyle = dark;
  g.fill(path);
  g.save();
  g.clip(path);
  g.fillStyle = mid;
  g.beginPath();
  g.moveTo(13, 53);
  g.bezierCurveTo(16, 27, 48, 0, 79, 13);
  g.bezierCurveTo(102, 18, 114, 29, 112, 54);
  g.bezierCurveTo(105, 62, 96, 60, 89, 66);
  g.bezierCurveTo(79, 72, 68, 65, 60, 72);
  g.bezierCurveTo(45, 79, 37, 69, 30, 66);
  g.quadraticCurveTo(19, 66, 13, 53);
  g.fill();
  g.fillStyle = light;
  g.beginPath();
  g.moveTo(22, 39);
  g.bezierCurveTo(25, 17, 46, 11 + high, 64, 18 + high);
  g.quadraticCurveTo(82, 13 + high, 89, 23 + high);
  g.bezierCurveTo(89, 31, 78, 34, 72, 33 + high);
  g.bezierCurveTo(60, 40, 53, 30, 45, 42);
  g.bezierCurveTo(37, 49, 29, 47, 22, 39);
  g.fill();
  g.restore();
  g.translate(-shift, 0);
}

function pine(g: CanvasRenderingContext2D): void {
  for (const [x, top, w, bottom, color] of [
    [61, 42, 99, 88, '#557c64'],
    [61, 28, 82, 69, '#638c70'],
    [61, 12, 62, 53, '#7e9e7b'],
  ] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, top);
    g.quadraticCurveTo(x - 10, bottom - 20, x - w / 2, bottom - 4);
    g.quadraticCurveTo(x - w / 2 + 12, bottom + 3, x - 11, bottom);
    g.quadraticCurveTo(x + 1, bottom + 5, x + 13, bottom - 1);
    g.quadraticCurveTo(x + w / 2 - 10, bottom + 2, x + w / 2, bottom - 4);
    g.quadraticCurveTo(x + 11, bottom - 23, x, top);
    g.fill();
  }
}

function fruits(g: CanvasRenderingContext2D, red: boolean): void {
  const positions: readonly (readonly [number, number, number])[] = red
    ? [
        [38, 46, 6],
        [66, 39, 6],
        [89, 61, 7],
      ]
    : [
        [41, 58, 7],
        [70, 32, 6],
        [91, 55, 6.5],
      ];
  for (const [x, y, r] of positions) {
    oval(g, x + 0.6, y + 1.4, r, r * 0.9, red ? '#b14d41' : '#cb793e');
    oval(g, x - 0.6, y - 0.6, r * 0.91, r * 0.82, red ? '#dc6958' : '#e7a24f');
    g.fillStyle = '#466f4d';
    g.beginPath();
    g.moveTo(x, y - r + 1.2);
    g.quadraticCurveTo(x + 3, y - r - 4, x + 6, y - r - 2);
    g.quadraticCurveTo(x + 4, y - r + 1, x, y - r + 1.2);
    g.fill();
  }
}

export function paintATree(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: Tree,
  seed: number,
  ready = false,
  foot = 104 / 128,
): void {
  g.save();
  g.scale(w / 128, h / 128);
  g.translate(0, (foot - 104 / 128) * 128);
  const bend = ((seed % 7) - 3) * 0.7;
  wood(g, bend);
  if (kind === 'pine') pine(g);
  else broadleaf(g, kind, bend);
  if (ready && (kind === 'apple' || kind === 'orange')) fruits(g, kind === 'apple');
  g.restore();
}
