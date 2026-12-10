// A plaster cottage. Artwork only: same 190×150 projection as the house lot
// and the door still meets that lot at x=129, facing the front of the village.
type Point = readonly [number, number];

const FRONT_ORIGIN_X = 62;
const FRONT_ORIGIN_Y = 84;
const FRONT_TILT = -0.077;

function path(g: CanvasRenderingContext2D, points: readonly Point[]): void {
  g.beginPath();
  g.moveTo(...points[0]!);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.closePath();
}

function shape(g: CanvasRenderingContext2D, paint: string | CanvasGradient, points: readonly Point[]): void {
  path(g, points);
  g.fillStyle = paint;
  g.fill();
}

function line(g: CanvasRenderingContext2D, paint: string, w: number, ...points: Point[]): void {
  g.beginPath();
  g.moveTo(...points[0]!);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.strokeStyle = paint;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
}

function panel(
  g: CanvasRenderingContext2D,
  paint: string | CanvasGradient,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 1,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = paint;
  g.fill();
}

function contact(g: CanvasRenderingContext2D): void {
  g.save();
  g.translate(99, 134.5);
  g.rotate(-0.06);
  g.scale(1, 0.154);
  const shadow = g.createRadialGradient(-5, -6, 20, 0, 0, 89);
  shadow.addColorStop(0, '#4f4c3a58');
  shadow.addColorStop(0.66, '#584e3b25');
  shadow.addColorStop(1, '#584e3b00');
  g.fillStyle = shadow;
  g.beginPath();
  g.ellipse(0, 0, 89, 89, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

const frontBody: readonly Point[] = [
  [62, 76],
  [168, 68],
  [168, 126],
  [62, 135],
];
const sideBody: readonly Point[] = [
  [18, 74],
  [46, 51],
  [62, 78],
  [62, 135],
  [18, 119],
];

function foundation(g: CanvasRenderingContext2D): void {
  shape(g, '#9b8d76', [
    [18, 113],
    [62, 128],
    [62, 137],
    [18, 121],
  ]);
  shape(g, '#a99a80', [
    [62, 128],
    [168, 120],
    [168, 128.5],
    [62, 137],
  ]);
  line(g, '#60614a45', 1.15, [18, 120.7], [62, 136.6], [167, 128.3]);
  line(g, '#eee2bb5c', 1.0, [18.4, 113.2], [62, 128.5], [167.6, 120.1]);
  line(g, '#72634f48', 0.62, [21, 117.4], [61.6, 131.6], [166.5, 124.1]);
  for (const [x, y] of [
    [76, 127.5],
    [93, 130],
    [114, 124.6],
    [136, 125.8],
    [151, 121.7],
    [35, 119.1],
    [51, 126.8],
  ] as const)
    line(g, '#6c5b4a64', 0.55, [x, y], [x, y + 3]);
}

function roof(g: CanvasRenderingContext2D, light: string, shade: string): void {
  const topL: Point = [45, 26];
  const topR: Point = [146, 19];
  const botR: Point = [179, 65];
  const botL: Point = [78, 75];
  const tileFace = [topL, topR, botR, botL];
  shape(g, shade, [
    [11, 71],
    [72, 80],
    [78, 75],
    [179, 64],
    [176, 75],
    [79, 85],
    [71, 89],
    [12, 80],
  ]);
  shape(g, shade, [
    [45, 26],
    [78, 75],
    [72, 80],
    [11, 71],
  ]);
  shape(g, light, tileFace);

  function roofPoint(u: number, v: number): Point {
    const x = (1 - v) * (topL[0] + (topR[0] - topL[0]) * u) + v * (botL[0] + (botR[0] - botL[0]) * u);
    const y = (1 - v) * (topL[1] + (topR[1] - topL[1]) * u) + v * (botL[1] + (botR[1] - botL[1]) * u);
    return [x, y];
  }

  g.save();
  path(g, tileFace);
  g.clip();
  for (let row = 0; row < 6; row++) {
    const v = (row + 0.5) / 6;
    line(g, '#2636303b', 1.05, roofPoint(-0.14, v), roofPoint(0.51, v + 0.007), roofPoint(1.12, v - 0.005));
    line(g, '#fff0c61c', 0.74, roofPoint(-0.07, v + 0.027), roofPoint(1.03, v + 0.028));
    for (let k = 0; k <= 6; k++) {
      const u = k / 6 + (row % 2) * 0.071 + (((row * 5 + k * 3) % 7) - 3) * 0.0053;
      const end = Math.min(1.03, v + 0.16);
      if (((row + 3) * (k + 4)) % 7 < 2)
        shape(g, k % 2 === 1 ? '#292f300c' : '#fff0bf12', [
          roofPoint(u, v + 0.016),
          roofPoint(u + 0.15, v + 0.016),
          roofPoint(u + 0.156, end),
          roofPoint(u + 0.003, end),
        ]);
      line(g, '#1f2c2a37', 0.83, roofPoint(u, v + 0.018), roofPoint(u + 0.006, end));
    }
  }
  g.restore();

  // Gable joints and a rounded slim ridge cap make the roof read as material,
  // rather than a colored trapezoid. Keep flat muted faces matching the world.
  line(g, '#283b3459', 1.02, [12, 70.5], [44.8, 27.4], [77, 75.7]);
  line(g, '#fff0cc49', 0.84, [14, 70.4], [44.7, 30.9], [74.9, 75.5]);
  line(g, '#293c333b', 1.0, [26, 61.8], [61.8, 66.9]);
  line(g, '#293c3332', 0.8, [35, 47.7], [53.5, 50.2]);
  line(g, '#e5d4a853', 1.05, [13, 79.4], [71, 87.2], [79.4, 83.3], [175.5, 73.9]);
  line(g, shade, 3.8, [45.9, 26.7], [146.4, 19.7]);
  line(g, '#faebbe69', 1.4, [46.3, 25.7], [145.8, 18.7]);
}

function frontWindow(g: CanvasRenderingContext2D): void {
  panel(g, '#675c485b', 14, 10, 31.3, 24.5, 3);
  panel(g, '#ad8a64', 14, 8.7, 29.6, 24.4, 2.5);
  panel(g, '#f5ddaf', 15.3, 9.2, 27.1, 22.8, 2.1);
  panel(g, '#789187', 17.7, 11.7, 22.3, 18.8, 1.25);
  shape(g, '#f2dd9e34', [
    [18.5, 23.2],
    [38.8, 27.3],
    [38.8, 29.8],
    [18.5, 29.8],
  ]);
  shape(g, '#d7dfc766', [
    [18.6, 12.5],
    [31.4, 12.5],
    [23.4, 26.9],
    [18.6, 28.8],
  ]);
  line(g, '#f4deb1', 1.7, [29, 11.4], [29, 31]);
  line(g, '#ead2a1', 1.4, [18, 21], [39.6, 21]);
  panel(g, '#8d6c4f', 13, 32.1, 32.8, 3.6, 1);
  panel(g, '#dcc298', 13.4, 31.7, 31.9, 1.55, 0.45);
}

function sideWindow(g: CanvasRenderingContext2D): void {
  g.save();
  g.transform(1, 0.32, 0, 1, 26, 94);
  panel(g, '#8b7359', 0, 0, 19.8, 16.8, 1.6);
  panel(g, '#d8bd91', 0.8, 0.9, 18.1, 15.0, 1.25);
  panel(g, '#788a7e', 2.6, 2.7, 14.8, 11.2, 0.85);
  line(g, '#d8bd91', 1.05, [10.2, 3.1], [10.2, 13.5]);
  panel(g, '#97795b', -0.8, 15.2, 21.5, 2.3, 0.7);
  g.restore();
}

function doorway(g: CanvasRenderingContext2D): void {
  panel(g, '#71583980', 52.5, 8.5, 31.4, 46.9, 3.8);
  panel(g, '#a6815d', 52.4, 6.9, 30.1, 45.4, 3.6);
  panel(g, '#e1c294', 53.6, 7.3, 27.4, 44, 2.8);
  panel(g, '#685446', 56.4, 10.1, 22.8, 41.9, 2.15);
  panel(g, '#aa815f', 57.6, 11.4, 19.8, 40.1, 1.7);
  panel(g, '#78594083', 59.7, 16.0, 15.7, 22.3, 1.6);
  panel(g, '#b48d69', 60.8, 17.2, 13.4, 20.1, 1.25);
  line(g, '#d6ac8270', 0.65, [61.8, 36.4], [61.8, 18.9], [73, 18.9]);
  line(g, '#d8a67785', 0.72, [60.8, 45.4], [73.9, 45.4]);
  line(g, '#69503c3d', 0.56, [60.5, 47.8], [74.4, 47.8]);
  panel(g, '#7b5d3e', 72.2, 35.3, 2.7, 5, 0.85);
  g.fillStyle = '#ead098';
  g.beginPath();
  g.ellipse(73.45, 37.3, 1.7, 1.45, 0, 0, Math.PI * 2);
  g.fill();
  panel(g, '#e6c49d', 53, 5.4, 29.8, 2.65, 1.15);
}

function step(g: CanvasRenderingContext2D): void {
  shape(g, '#9a8c76', [
    [109, 132],
    [149, 129],
    [155, 138],
    [155, 142],
    [106, 146],
    [104, 141],
  ]);
  shape(g, '#cbbba0', [
    [109, 132],
    [149, 129],
    [155, 138.5],
    [105, 142.3],
  ]);
  line(g, '#e7d3aa', 0.9, [106, 141.9], [154, 138.4]);
  line(g, '#82755f5a', 0.7, [129, 131], [130.5, 140.3]);
}

/** A house sprite in the existing lot with a front door at 0.68 of its width. */
export function paintAHouse(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: readonly [string, string],
): void {
  g.save();
  g.scale(w / 190, h / 150);
  contact(g);
  shape(g, '#cbbb9f', sideBody);
  shape(g, '#eee1c4', frontBody);
  line(g, '#fff0cc86', 1.2, [62.7, 77.5], [62.7, 131.7]);
  line(g, '#7e6b555a', 1.6, [61.1, 81.4], [61.1, 132.6]);
  shape(g, '#79655046', [
    [61.9, 78.5],
    [168, 70],
    [168, 80.5],
    [62, 89.1],
  ]);
  shape(g, '#89715b26', [
    [18, 76.4],
    [61.8, 84],
    [61.8, 92.1],
    [18, 84.2],
  ]);
  for (const [x, y, len] of [
    [20, 90.8, 3.8],
    [43, 121.9, 5.2],
    [46, 98.8, 5.0],
    [68, 116.5, 3.7],
    [98, 118.4, 5.0],
    [108, 91.6, 7.0],
    [156, 113.5, 7.1],
    [154, 88.9, 4.2],
  ] as const)
    line(g, '#8a6c4b25', 0.75, [x, y], [x + len, y - 0.3]);

  sideWindow(g);
  foundation(g);
  g.save();
  g.transform(1, FRONT_TILT, 0, 1, FRONT_ORIGIN_X, FRONT_ORIGIN_Y);
  frontWindow(g);
  doorway(g);
  g.restore();
  step(g);
  roof(g, ...colors);
  g.restore();
}
