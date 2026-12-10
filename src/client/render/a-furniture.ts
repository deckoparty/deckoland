// Island furniture uses shallow, matte planes and the same contact point as
// the original stamps. All six silhouettes read without a stroke outline.
type Point = readonly [number, number];

function fill(g: CanvasRenderingContext2D, ink: string, ...p: Point[]): void {
  g.fillStyle = ink;
  g.beginPath();
  g.moveTo(...p[0]!);
  for (const v of p.slice(1)) g.lineTo(...v);
  g.closePath();
  g.fill();
}
function round(g: CanvasRenderingContext2D, ink: string, x: number, y: number, w: number, h: number, r = 2): void {
  g.fillStyle = ink;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
function oval(g: CanvasRenderingContext2D, ink: string, x: number, y: number, w: number, h: number, a = 0): void {
  g.fillStyle = ink;
  g.beginPath();
  g.ellipse(x, y, w, h, a, 0, 2 * Math.PI);
  g.fill();
}
function shade(g: CanvasRenderingContext2D, w: number, h: number): void {
  oval(g, '#50643735', 65, 103, w, h);
  oval(g, '#4d594221', 64, 103, w * 0.66, h * 0.65);
}
function sprig(g: CanvasRenderingContext2D, x: number, y: number, h: number): void {
  g.strokeStyle = '#5b7444';
  g.lineWidth = 2.1;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x - 2, y - h * 0.52, x + 1, y - h);
  g.stroke();
  oval(g, '#78944e', x - 4, y - h * 0.55, 7, 3.1, 0.5);
  oval(g, '#8ca65e', x + 6, y - h * 0.78, 7, 3, -0.57);
}

export const A_STAMPS = [
  'sapling',
  'bench',
  'mat',
  'flowers',
  'fence',
  'lantern',
  'mailbox',
  'planter',
  'seeds',
] as const;
export type AStamp = (typeof A_STAMPS)[number];

export function paintAProp(g: CanvasRenderingContext2D, name: Exclude<AStamp, 'mailbox'>): void {
  if (name === 'bench') {
    shade(g, 28, 5);
    round(g, '#775f46', 44, 84, 4.5, 20);
    round(g, '#775f46', 80, 84, 4.5, 20);
    round(g, '#927452', 48, 69, 4, 25);
    round(g, '#927452', 76, 69, 4, 25);
    round(g, '#ad8a5e', 44, 70, 40, 12, 3.4);
    round(g, '#c3a477', 45, 70, 38, 5.5, 2.5);
    fill(g, '#c9aa7b', [45, 87], [82, 87], [88, 95], [39, 95]);
    round(g, '#a28258', 39, 94, 49, 4, 1.5);
    return;
  }
  if (name === 'mat') {
    shade(g, 30, 4.5);
    fill(g, '#768f8d', [44, 86], [82, 86], [92, 108], [35, 108]);
    fill(g, '#8caaa3', [47, 87], [79, 87], [88, 105], [39, 105]);
    fill(g, '#ece2b8', [45, 92], [81, 92], [83, 95], [44, 95]);
    fill(g, '#e5d7ad', [41, 101], [86, 101], [88, 104], [40, 104]);
    for (const x of [40, 48, 56, 64, 72, 80, 88]) round(g, '#b8c2a2', x, 107, 1.5, 3.3, 0.5);
    return;
  }
  if (name === 'flowers') {
    shade(g, 23, 6);
    oval(g, '#8f7753', 64, 101, 22, 6);
    oval(g, '#a58b61', 63, 98, 21, 5);
    for (const [x, y, h, color] of [
      [49, 99, 13, '#f0d799'],
      [65, 100, 20, '#e5a69a'],
      [78, 101, 12, '#f5e8bd'],
    ] as const) {
      sprig(g, x, y, h);
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5;
        oval(g, color, x + 1 + Math.sin(a) * 2.7, y - h + Math.cos(a) * 2.7, 2.7, 2.7);
      }
      oval(g, '#bea267', x + 1, y - h, 1.8, 1.8);
    }
    return;
  }
  if (name === 'fence') {
    shade(g, 28, 5.5);
    for (const y of [84, 94]) {
      round(g, '#9c825f', 40, y, 48, 4.8, 1.2);
      round(g, '#c8ad7d', 40, y, 48, 2, 1.1);
    }
    for (const x of [43, 81]) {
      round(g, '#9b805b', x, 77, 5.7, 27, 2.2);
      round(g, '#c5ab7c', x, 77, 3.8, 24, 1.45);
      oval(g, '#796649', x + 2.3, 87, 0.75, 0.75);
    }
    return;
  }
  if (name === 'lantern') {
    shade(g, 12, 4.4);
    round(g, '#637360', 59, 100, 11, 4.5, 2);
    round(g, '#657664', 62, 78, 4.4, 25, 1.5);
    round(g, '#d8bb78', 56, 68, 16, 16, 3);
    round(g, '#ead69d', 56, 67, 13, 13, 3);
    round(g, '#657664', 62.5, 69, 2, 13, 0.7);
    fill(g, '#506856', [52, 69], [57, 64], [64, 61], [71, 64], [76, 69]);
    round(g, '#84937a', 55, 68, 17, 1.5, 0.6);
    round(g, '#627261', 56, 81, 16, 3, 1.3);
    return;
  }
  if (name === 'planter') {
    shade(g, 16, 4);
    sprig(g, 63, 93, 24);
    oval(g, '#a4b36d', 64, 68, 5.4, 7, 0.3);
    fill(g, '#b27664', [49, 92], [79, 92], [74, 103], [54, 103]);
    oval(g, '#7f6b52', 64, 90, 13, 3.2);
    round(g, '#d29b83', 48, 91, 32, 5.5, 2);
    return;
  }
  if (name === 'seeds') {
    shade(g, 16, 3);
    round(g, '#bc986d', 49, 68, 30, 35, 3.5);
    round(g, '#dfc895', 49, 68, 28, 32, 3.5);
    round(g, '#f1e1b5', 53, 75, 20, 17, 1.5);
    oval(g, '#8a9b60', 59, 84, 4, 2.7, 0.5);
    oval(g, '#96a66e', 67, 81, 4.5, 2.7, -0.5);
    return;
  }
  shade(g, 13, 4);
  sprig(g, 63, 102, 23);
  oval(g, '#a0b269', 65, 78, 4.7, 6.2, 0.33);
}
