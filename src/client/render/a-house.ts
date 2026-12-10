// Front-elevated island house. Broad color planes, like the trees and shore.
// The lot, doorway and step retain the same world anchors.
type P = readonly [number, number];

function poly(g: CanvasRenderingContext2D, paint: string, points: P[]): void {
  g.fillStyle = paint;
  g.beginPath();
  g.moveTo(...points[0]!);
  for (const p of points.slice(1)) g.lineTo(...p);
  g.closePath();
  g.fill();
}

function rect(g: CanvasRenderingContext2D, paint: string, x: number, y: number, w: number, h: number, r = 1): void {
  g.fillStyle = paint;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

function roof(g: CanvasRenderingContext2D, base: string, edge: string): void {
  g.fillStyle = edge;
  g.beginPath();
  g.moveTo(15, 71);
  g.quadraticCurveTo(9, 69, 15, 65);
  g.quadraticCurveTo(31, 52, 44, 28);
  g.quadraticCurveTo(48, 23, 54, 24);
  g.quadraticCurveTo(93, 28, 137, 24);
  g.quadraticCurveTo(143, 23, 147, 29);
  g.quadraticCurveTo(160, 52, 177, 65);
  g.quadraticCurveTo(183, 70, 177, 72);
  g.quadraticCurveTo(99, 79, 15, 71);
  g.fill();

  g.fillStyle = base;
  g.beginPath();
  g.moveTo(16, 65);
  g.quadraticCurveTo(34, 52, 48, 28);
  g.quadraticCurveTo(92, 32, 143, 28);
  g.quadraticCurveTo(157, 52, 176, 65);
  g.quadraticCurveTo(98, 73, 16, 65);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#f2edc225';
  g.beginPath();
  g.moveTo(16, 25);
  g.lineTo(145, 23);
  g.quadraticCurveTo(102, 27, 81, 49);
  g.quadraticCurveTo(53, 63, 16, 57);
  g.fill();
  for (const [y, left, right] of [
    [40, 36, 153],
    [51, 26, 164],
    [62, 15, 175],
  ] as const) {
    g.strokeStyle = edge;
    g.globalAlpha = 0.43;
    g.lineWidth = 1.25;
    g.beginPath();
    g.moveTo(left, y);
    g.quadraticCurveTo(96, y + 9, right, y);
    g.stroke();
  }
  g.restore();
}

/** The cast shadow belongs to the ground, not the depth-sorted facade. */
export function paintAHouseShadow(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.save();
  g.scale(w / 190, h / 150);
  g.translate(105, 135);
  g.scale(1, 0.14);
  const shade = g.createRadialGradient(-11, -10, 24, 0, 0, 89);
  shade.addColorStop(0, '#465d3b66');
  shade.addColorStop(0.68, '#465d3b3b');
  shade.addColorStop(1, '#465d3b00');
  g.fillStyle = shade;
  g.beginPath();
  g.arc(0, 0, 89, 0, 2 * Math.PI);
  g.fill();
  g.restore();
}

export function paintAHouse(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: readonly [string, string],
): void {
  g.save();
  g.scale(w / 190, h / 150);

  rect(g, '#e2d6b6', 25, 62, 140, 73, 4);
  poly(g, '#c8b897', [
    [157, 71],
    [166, 67],
    [166, 130],
    [157, 135],
  ]);
  poly(g, '#f4e8c8', [
    [25, 71],
    [118, 75],
    [106, 95],
    [87, 127],
    [26, 128],
  ]);
  poly(g, '#b6a78b', [
    [25, 66],
    [165, 65],
    [165, 78],
    [101, 81],
    [25, 76],
  ]);
  rect(g, '#ac9e7f', 26, 128, 138, 7, 2);

  // A simple inset timber window; warm lights and no reflective gloss.
  rect(g, '#a38660', 46, 88, 39, 31, 4);
  rect(g, '#f3dba3', 50, 91, 31, 22, 2.5);
  poly(g, '#ddc68f', [
    [50, 102],
    [81, 97],
    [81, 114],
    [50, 114],
  ]);
  rect(g, '#ac8d63', 64, 90.5, 2.5, 24, 0.5);
  rect(g, '#a68b65', 43, 115, 45, 4.5, 2);

  // One recessed doorway, one broad wooden door, one round knob.
  rect(g, '#8d7357', 110, 81, 37, 55, 5);
  rect(g, '#b59871', 114, 84, 29, 50, 3);
  rect(g, '#a2845e', 137, 87, 5, 46, 1.5);
  rect(g, '#f0d39b', 135, 110, 3.6, 3.6, 1.8);
  rect(g, '#ad9b7c', 109, 135, 40, 8, 3);
  rect(g, '#cbbb99', 111, 134, 36, 5, 2);
  roof(g, ...colors);

  g.restore();
}
