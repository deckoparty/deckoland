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

function rect(
  g: CanvasRenderingContext2D,
  paint: string,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[] = 1,
): void {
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

/** Lay curved snow over the existing roof; the eave and its original paint still show. */
export function paintARoofSnow(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.save();
  g.scale(w / 190, h / 150);
  const cap = (color: string, drop: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(31, 57 + drop);
    g.quadraticCurveTo(40, 42, 48, 29);
    g.quadraticCurveTo(51, 24, 60, 26);
    g.quadraticCurveTo(98, 29, 136, 25);
    g.quadraticCurveTo(143, 25, 147, 32);
    g.quadraticCurveTo(154, 43, 164, 57 + drop);
    g.quadraticCurveTo(161, 61 + drop, 149, 58 + drop);
    g.quadraticCurveTo(137, 55 + drop, 125, 60 + drop);
    g.quadraticCurveTo(117, 62 + drop, 103, 59 + drop);
    g.quadraticCurveTo(86, 54 + drop, 75, 60 + drop);
    g.quadraticCurveTo(65, 62 + drop, 52, 57 + drop);
    g.quadraticCurveTo(39, 54 + drop, 31, 57 + drop);
    g.fill();
  };
  cap('#bacccb', 3.5);
  cap('#edf1e7', 0);
  g.strokeStyle = '#fbfaf0b0';
  g.lineWidth = 1.7;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(60, 33);
  g.quadraticCurveTo(104, 38, 135, 32);
  g.stroke();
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

/** Shared front elevation, square foundation and narrow shaded right reveal. */
function facade(g: CanvasRenderingContext2D): void {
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
}

export function paintAHouse(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: readonly [string, string],
): void {
  g.save();
  g.scale(w / 190, h / 150);

  facade(g);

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

/** Wider shop on the same projection. doorMix comes from the real map entrance. */
export function paintAShop(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: readonly [string, string],
  doorMix: number,
): void {
  g.save();
  g.scale(w / 190, h / 150);
  facade(g);

  const door = 190 * doorMix;
  const left = door - 27;
  // Recessed front door; its threshold is centered exactly on the entrance.
  rect(g, '#776e5a', door - 16, 94, 32, 41, 3);
  rect(g, '#6f8274', door - 12, 96, 24, 37, 2);
  rect(g, '#c5d0af', door - 8, 100, 16, 14, 1.5);
  rect(g, '#506c62', door - 8, 110, 16, 4, 1);
  rect(g, '#e0c289', door + 6, 120, 3.5, 3.5, 1.75);
  rect(g, '#ac9b7b', door - 20, 135, 40, 8, 2.5);
  rect(g, '#cbbc9c', door - 19, 134, 38, 5, 2);

  // The display window reads as a storefront, not as another home.
  rect(g, '#a08a68', door + 22, 94, 42, 28, 3);
  rect(g, '#efd89d', door + 25, 97, 36, 20, 2);
  rect(g, '#ac8861', door + 29, 108, 8, 8, 1.5);
  rect(g, '#b47d60', door + 38, 105, 9, 11, 1.5);
  rect(g, '#948f64', door + 48, 108, 9, 8, 1.5);
  rect(g, '#aa916a', door + 42, 97, 2, 20, 0.5);
  rect(g, '#a18c68', door + 21, 120, 44, 4, 1.75);

  roof(g, ...colors);
  // Sign sits level on the fascia, like the shared foundation and windows.
  rect(g, '#796c55', door - 18, 70, 36, 16, 3);
  rect(g, '#f4e3b8', door - 16.5, 71, 33, 13.5, 2.5);
  g.fillStyle = '#534a3a';
  g.font = 'bold 9.5px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('상점', door, 78);

  // Broad cloth canopy, shallow like the roof. Muted stripes and straight eaves.
  rect(g, '#54463026', left - 1, 91, 94, 10, 3);
  for (let i = 0; i < 9; i++) {
    const x = left + i * 10;
    const inset = (4 - i) * 1.7;
    const light = i % 2 === 1;
    poly(g, light ? '#e8d9ac' : '#86a083', [
      [x + inset, 84],
      [x + 10 + inset - 1.7, 84],
      [x + 10.1, 94],
      [x, 94],
    ]);
    rect(g, light ? '#cfbc97' : '#687e69', x, 93, 10.2, 5, [0, 0, 2, 2]);
  }
  g.restore();
}
