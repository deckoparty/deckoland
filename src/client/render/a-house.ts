// Front-elevated cottage for the A island. One level facade, a narrow roof
// plane, warm matte materials. Door and step anchor the unchanged home lot.
type P = readonly [number, number];

function poly(g: CanvasRenderingContext2D, paint: string, points: readonly P[]): void {
  g.fillStyle = paint;
  g.beginPath();
  g.moveTo(...points[0]!);
  for (const p of points.slice(1)) g.lineTo(...p);
  g.closePath();
  g.fill();
}

function stroke(g: CanvasRenderingContext2D, paint: string, width: number, ...points: P[]): void {
  g.strokeStyle = paint;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...points[0]!);
  for (const p of points.slice(1)) g.lineTo(...p);
  g.stroke();
}

function rect(
  g: CanvasRenderingContext2D,
  paint: string,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 1,
): void {
  g.fillStyle = paint;
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.fill();
}

function contact(g: CanvasRenderingContext2D): void {
  g.save();
  g.translate(96, 136);
  g.scale(1, 0.15);
  const shade = g.createRadialGradient(-4, -2, 16, 0, 0, 91);
  shade.addColorStop(0, '#55493459');
  shade.addColorStop(0.66, '#55493422');
  shade.addColorStop(1, '#55493400');
  g.fillStyle = shade;
  g.beginPath();
  g.ellipse(0, 0, 91, 91, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function roof(g: CanvasRenderingContext2D, base: string, edge: string): void {
  // The 26px covered top is the only projected roof surface. Its horizontal
  // courses meet short hips at either end, rather than a visible side wall.
  const roofPlane: readonly P[] = [
    [15, 61],
    [43, 33],
    [149, 33],
    [177, 61],
  ];
  poly(g, base, roofPlane);
  g.save();
  g.beginPath();
  g.moveTo(...roofPlane[0]!);
  for (const p of roofPlane.slice(1)) g.lineTo(...p);
  g.closePath();
  g.clip();
  for (const [row, y] of [36, 43, 50, 57].entries()) {
    stroke(g, '#35413938', 0.95, [17, y], [78, y - 0.1], [112, y + 0.16], [176, y]);
    if (row < 3) stroke(g, '#f9edc21f', 0.7, [18, y + 0.9], [177, y + 0.9]);
    for (let k = 0; k < 9; k++) {
      const x = 18 + k * 18.6 + (row % 2) * 7.8 + ((((row + 2) * (k + 1)) % 5) - 2) * 0.5;
      if ((k * 3 + row * 2) % 7 < 2)
        poly(g, k % 2 ? '#1d312810' : '#f6e8c413', [
          [x, y + 0.8],
          [x + 17.7, y + 0.8],
          [x + 17.1, y + 6.7],
          [x - 0.3, y + 6.7],
        ]);
      stroke(g, '#293c3338', 0.7, [x, y + 0.6], [x - 0.35, y + 6.7]);
    }
  }
  g.restore();
  stroke(g, edge, 3.8, [43.5, 32.4], [148.5, 32.4]);
  stroke(g, '#f3e8c13f', 0.83, [45, 31.2], [147, 31.2]);
  stroke(g, edge, 3.1, [16.4, 60.1], [44.4, 33.1]);
  stroke(g, edge, 3.1, [147.6, 33.1], [174.9, 60.1]);
  rect(g, edge, 14.5, 60, 163, 9.4, 2.4);
  stroke(g, '#f7e9bd37', 0.82, [18, 61.2], [174, 61.2]);
  stroke(g, '#24332c45', 1.1, [17.4, 67.9], [174.4, 67.9]);
}

function window(g: CanvasRenderingContext2D): void {
  rect(g, '#a18b6a', 50.8, 88.8, 35.1, 27.9, 2.9);
  rect(g, '#d7b988', 50.6, 87.4, 34.7, 27.4, 2.7);
  rect(g, '#efdab0', 52.3, 88.9, 31.2, 24.2, 2.4);
  rect(g, '#77928a', 54.5, 90.8, 27, 21.1, 1.25);
  poly(g, '#d6e0c570', [
    [55.1, 91.3],
    [67.9, 91.3],
    [58.3, 110.5],
    [55.1, 110.5],
  ]);
  poly(g, '#b5b799', [
    [55.2, 108],
    [65.1, 108.5],
    [72.8, 105.7],
    [80.8, 107.6],
    [80.8, 111.3],
    [55.2, 111.3],
  ]);
  stroke(g, '#ebd8b0', 1.55, [68, 90.9], [68, 112.6]);
  stroke(g, '#ebd8b0', 1.55, [54.2, 101.6], [81.9, 101.6]);
  rect(g, '#a2815d', 48.5, 114.6, 39, 4.0, 1.05);
  rect(g, '#dec39a', 49.4, 114, 37.2, 1.3, 0.53);
}

function door(g: CanvasRenderingContext2D): void {
  rect(g, '#9a7b5d70', 111.2, 80.4, 35.8, 57, 3.4);
  rect(g, '#aa8764', 111.4, 79.6, 35.1, 56.6, 3.0);
  rect(g, '#d9b98a', 113.2, 80.7, 31.8, 54.9, 2.9);
  rect(g, '#725840', 116, 83.7, 26.1, 52.6, 2.2);
  rect(g, '#ac815a', 117.4, 85.4, 23.2, 50.1, 1.9);
  rect(g, '#956c4c', 120.6, 90.4, 16.8, 27.2, 1.9);
  rect(g, '#b48e66', 121.8, 91.7, 14.4, 24.4, 1.2);
  stroke(g, '#d7a77778', 0.68, [122.8, 114.7], [122.8, 92.9], [134.3, 92.9]);
  stroke(g, '#d4ab7f', 0.86, [120.5, 124], [137.4, 124]);
  stroke(g, '#7c573b70', 0.67, [120.8, 127.2], [137.1, 127.2]);
  rect(g, '#79613e', 134.9, 113.7, 2.7, 5.15, 0.9);
  g.fillStyle = '#ecce8f';
  g.beginPath();
  g.ellipse(136.1, 116.25, 1.72, 1.55, 0, 0, Math.PI * 2);
  g.fill();
  rect(g, '#e6c398', 111.6, 79, 34.8, 2.5, 1.05);

  // Slightly wider than the door, but always centred on x=129 and horizontal.
  poly(g, '#a09581', [
    [110, 134.3],
    [148, 134.3],
    [152, 142.1],
    [152, 145],
    [106, 145],
    [106, 142.1],
  ]);
  poly(g, '#c9bba0', [
    [110, 134.3],
    [148, 134.3],
    [152, 142],
    [106, 142],
  ]);
  stroke(g, '#e8d7b1', 0.8, [107.5, 141.8], [150.5, 141.8]);
  stroke(g, '#85796449', 0.63, [129, 135.3], [129, 141.1]);
}

/** Render the A-grid house in a 190×150 view projected onto the unchanged lot. */
export function paintAHouse(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: readonly [string, string],
): void {
  g.save();
  g.scale(w / 190, h / 150);
  contact(g);
  rect(g, '#eddfbf', 22, 61.5, 148, 72.6, 1.6);
  rect(g, '#c3ad86', 22, 65.8, 148, 5.5, 0.5);
  rect(g, '#fff0cc63', 23.4, 71.5, 1.65, 52.5, 0.43);
  rect(g, '#997d5627', 167.9, 71.5, 2.15, 55, 0.45);
  rect(g, '#b1a38b', 22, 125.8, 148, 9.45, 0.86);
  stroke(g, '#d9c9a6', 1.0, [22.6, 126], [169.2, 126]);
  stroke(g, '#786d5b56', 0.78, [22.8, 130.8], [169.3, 130.8]);
  stroke(g, '#74695866', 0.85, [22.3, 135], [169.8, 135]);
  for (const [x, y] of [
    [34, 126.5],
    [48, 130.9],
    [67, 126.5],
    [82, 130.9],
    [100, 126.5],
    [154, 130.9],
    [162, 126.5],
  ] as const)
    stroke(g, '#786b5469', 0.66, [x, y], [x, y + 3.75]);
  for (const [x, y, length] of [
    [29, 82.5, 8.4],
    [37, 119.9, 7],
    [92.3, 78.9, 4.1],
    [95.4, 120.3, 7.4],
    [153.9, 86.6, 8.5],
    [157, 116.1, 4.8],
  ] as const)
    stroke(g, '#a3885a2f', 0.68, [x, y], [x + length, y]);
  window(g);
  door(g);
  roof(g, ...colors);
  g.restore();
}
