type Tree = 'meadow' | 'pine' | 'apple' | 'orange';
type P = readonly [number, number];
type Palette = readonly [string, string, string, string];
const greens: Record<Tree, Palette> = {
  meadow: ['#a7be70', '#7fa261', '#5e834d', '#416747'],
  pine: ['#8eb083', '#639371', '#456f59', '#36584a'],
  apple: ['#b1bd69', '#8aaa62', '#65874f', '#476848'],
  orange: ['#95b16f', '#779d59', '#527f51', '#3b6849'],
};

function rand(seed: number): number {
  let n = Math.imul(seed ^ (seed >>> 12), 0x46ef5ed3);
  n = Math.imul(n ^ (n >>> 15), 0x6ba74bf5);
  return ((n ^ (n >>> 15)) >>> 0) / 2 ** 32;
}

function ellipse(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string | CanvasGradient,
): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  g.fill();
}

function petal(g: CanvasRenderingContext2D, x: number, y: number, length: number, turn: number, color: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(length * 0.16, -length * 0.46, length, -length * 0.18);
  g.quadraticCurveTo(length * 0.6, length * 0.28, 0, 0);
  g.fill();
  g.restore();
}

function crownPath(nodes: readonly P[]): Path2D {
  const path = new Path2D();
  for (const [i, [x, y]] of nodes.entries()) {
    const prev = nodes[(i + nodes.length - 1) % nodes.length]!;
    const next = nodes[(i + 1) % nodes.length]!;
    if (!i) path.moveTo((prev[0] + x) / 2, (prev[1] + y) / 2);
    path.quadraticCurveTo(x, y, (next[0] + x) / 2, (next[1] + y) / 2);
  }
  path.closePath();
  return path;
}

function shade(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): CanvasGradient {
  const brush = g.createRadialGradient(x, y, 0, x, y, r);
  brush.addColorStop(0, color);
  brush.addColorStop(1, '#00000000');
  return brush;
}

function trunk(g: CanvasRenderingContext2D, lean: number): void {
  g.save();
  g.translate(68, 104);
  g.scale(1, 0.29);
  ellipse(g, 0, 0, 39, 39, shade(g, -3, 0, 39, '#394b3377'));
  g.restore();
  const wood = g.createLinearGradient(52, 82, 77, 90);
  wood.addColorStop(0, '#a47950');
  wood.addColorStop(0.35, '#b99165');
  wood.addColorStop(0.7, '#896344');
  wood.addColorStop(1, '#694d3b');
  g.fillStyle = wood;
  g.beginPath();
  g.moveTo(47, 104);
  g.bezierCurveTo(61, 96, 58, 88, 57 + lean, 78);
  g.lineTo(45 + lean, 65);
  g.lineTo(53 + lean, 62);
  g.lineTo(63 + lean, 75);
  g.lineTo(76 + lean, 59);
  g.lineTo(83 + lean, 66);
  g.quadraticCurveTo(67 + lean, 84, 69, 94);
  g.quadraticCurveTo(69, 101, 81, 104);
  g.quadraticCurveTo(73, 107, 64, 103);
  g.quadraticCurveTo(55, 108, 47, 104);
  g.fill();
  g.beginPath();
  g.moveTo(61, 101);
  g.quadraticCurveTo(63, 88, 58 + lean, 78);
  g.strokeStyle = '#f0c48f70';
  g.lineWidth = 1.2;
  g.stroke();
  g.beginPath();
  g.moveTo(68, 100);
  g.quadraticCurveTo(66, 94, 67, 88);
  g.strokeStyle = '#543c3b88';
  g.stroke();
}

function deciduous(g: CanvasRenderingContext2D, kind: Tree, seed: number): void {
  const [light, middle, dark, base] = greens[kind];
  const apple = kind === 'apple';
  const orange = kind === 'orange';
  const nodes: readonly P[] = apple
    ? [
        [16, 52],
        [19, 39],
        [28, 32],
        [35, 20],
        [51, 13],
        [68, 15],
        [79, 21],
        [91, 20],
        [105, 28],
        [110, 39],
        [117, 51],
        [111, 67],
        [97, 75],
        [85, 76],
        [78, 82],
        [57, 85],
        [43, 81],
        [27, 76],
        [17, 66],
      ]
    : orange
      ? [
          [22, 42],
          [28, 29],
          [39, 23],
          [47, 12],
          [63, 10],
          [76, 16],
          [91, 17],
          [105, 30],
          [112, 40],
          [110, 55],
          [117, 63],
          [105, 75],
          [92, 79],
          [77, 82],
          [62, 80],
          [48, 84],
          [30, 75],
          [18, 66],
          [16, 51],
        ]
      : [
          [14, 54],
          [22, 44],
          [26, 29],
          [41, 24],
          [48, 13],
          [66, 10],
          [78, 17],
          [95, 19],
          [101, 32],
          [111, 40],
          [113, 54],
          [107, 65],
          [100, 77],
          [82, 80],
          [70, 85],
          [55, 79],
          [37, 79],
          [28, 71],
          [18, 67],
        ];
  const crown = crownPath(
    nodes.map(([x, y], i) => [x + (rand(seed + i * 17) - 0.5) * 6, y + (rand(seed + i * 73) - 0.5) * 5]),
  );
  const mass = g.createLinearGradient(38, 13, 95, 88);
  mass.addColorStop(0, light);
  mass.addColorStop(0.37, middle);
  mass.addColorStop(0.72, dark);
  mass.addColorStop(1, base);
  g.fillStyle = mass;
  g.fill(crown);
  g.save();
  g.clip(crown);
  for (const [x, y, r, tint] of [
    [40, 33, 31, '#e4df8c4a'],
    [63, 23, 28, '#d1d98768'],
    [90, 36, 29, '#bbd08a65'],
    [37, 66, 30, '#59864791'],
    [91, 70, 36, '#3d624893'],
    [67, 61, 30, '#a5bd6a67'],
  ] as const)
    ellipse(g, x, y, r, r, shade(g, x, y, r, tint));
  for (const [cx, cy, rotation] of [
    [39, 32, -0.35],
    [58, 24, -0.55],
    [79, 31, 0.2],
    [96, 42, 0.28],
    [34, 53, -0.35],
    [53, 50, -0.1],
    [70, 44, 0.22],
    [91, 61, 0.57],
    [60, 64, 0.5],
    [44, 67, 0.28],
    [76, 71, 0.05],
  ] as const) {
    for (let k = 0; k < 5; k++) {
      const n = seed + cx * 13 + cy * 41 + k * 103;
      const x = cx + (rand(n) - 0.5) * 19,
        y = cy + (rand(n + 27) - 0.5) * 14;
      const bright = rand(n + 61) > 0.4;
      petal(g, x, y, 4 + rand(n + 13) * 7, rotation + (rand(n + 88) - 0.5) * 1.35, bright ? '#e2e6a251' : '#456c5049');
      if (bright && k % 2 === 0) petal(g, x + 1, y + 1, 2.7, rotation + 0.83, '#a9c77e68');
    }
  }
  g.restore();
}

function conifer(g: CanvasRenderingContext2D): void {
  const [light, mid, dark, base] = greens.pine;
  for (const [top, width, bottom] of [
    [12, 37, 48],
    [28, 47, 65],
    [44, 61, 85],
  ] as const) {
    const l = 62 - width * 0.84,
      r = 64 + width * 0.77;
    const path = new Path2D();
    path.moveTo(60, top);
    path.bezierCurveTo(59, top + 9, 48, bottom - 11, l, bottom - 3);
    path.quadraticCurveTo(l + 7, bottom + 4, l + 23, bottom - 1);
    path.quadraticCurveTo(53, bottom + 6, 61, bottom + 1);
    path.quadraticCurveTo(76, bottom + 7, 86, bottom);
    path.quadraticCurveTo(r - 3, bottom + 3, r, bottom - 4);
    path.quadraticCurveTo(77, bottom - 16, 60, top);
    const tone = g.createLinearGradient(39, top + 1, 85, bottom);
    tone.addColorStop(0, light);
    tone.addColorStop(0.29, mid);
    tone.addColorStop(0.76, dark);
    tone.addColorStop(1, base);
    g.fillStyle = tone;
    g.fill(path);
    g.save();
    g.clip(path);
    for (let i = 0; i < 8; i++) {
      const n = top * 9 + i * 13;
      petal(
        g,
        45 + rand(n) * 31,
        top + 4 + rand(n + 7) * (bottom - top - 6),
        4 + rand(n + 11) * 9,
        i % 2 ? 2.31 : 0.54,
        '#dbecab42',
      );
    }
    g.restore();
  }
}

function fruit(g: CanvasRenderingContext2D, type: Tree): void {
  for (const [x, y, r] of [
    [38, 47, 6.8],
    [68, 34, 6.6],
    [88, 60, 7.4],
  ] as const) {
    const red = type === 'apple';
    ellipse(g, x + 1.2, y + 2.1, r + 1, r, '#30482b55');
    const skin = g.createRadialGradient(x - r * 0.27, y - r * 0.35, 0, x, y, r * 1.2);
    skin.addColorStop(0, red ? '#f49774' : '#ffcf70');
    skin.addColorStop(0.52, red ? '#dd6551' : '#f3a34b');
    skin.addColorStop(1, red ? '#a54438' : '#cc6e35');
    ellipse(g, x, y, r, red ? r * 0.87 : r * 0.97, skin);
    if (red) ellipse(g, x - r * 0.22, y - r * 0.54, r * 0.44, r * 0.34, skin);
    ellipse(g, x - r * 0.28, y - r * 0.25, r * 0.22, r * 0.14, '#ffe8b69e');
    g.beginPath();
    g.moveTo(x, y - r * 0.7);
    g.quadraticCurveTo(x + 0.1, y - r * 1.08, x + 2, y - r * 1.24);
    g.strokeStyle = '#65462e';
    g.lineWidth = 1.05;
    g.stroke();
    petal(g, x + 1, y - r * 0.87, r * 1.3, -0.61, '#67954a');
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
  trunk(g, (rand(seed) - 0.5) * 7);
  if (kind === 'pine') conifer(g);
  else deciduous(g, kind, seed);
  if (ready) fruit(g, kind);
  g.restore();
}
