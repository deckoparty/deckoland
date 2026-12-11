// Dami the squirrel, who sends Deckos up the acorn tree, and the tree itself.
// Plain canvas shapes so the same drawing works in the world, the talk panel and the climb.

const FUR = '#c77d3e';
const FUR_DARK = '#8f5126';
const BELLY = '#f4dcb4';
const INK = '#2b1d14';

/** A squirrel standing on its hind legs, feet at (x, y), about `s` pixels tall. */
export function paintSquirrel(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  face: 1 | -1 = 1,
  wave = 0,
): void {
  g.save();
  g.translate(x, y);
  g.scale((face * s) / 100, s / 100);
  // Big curled tail behind.
  g.fillStyle = FUR_DARK;
  g.beginPath();
  g.moveTo(-14, -8);
  g.bezierCurveTo(-62, -10, -64, -78, -34, -96);
  g.bezierCurveTo(-12, -108, 4, -92, -10, -80);
  g.bezierCurveTo(-34, -70, -26, -40, -6, -30);
  g.fill();
  g.fillStyle = FUR;
  g.beginPath();
  g.moveTo(-12, -14);
  g.bezierCurveTo(-52, -16, -54, -74, -32, -88);
  g.bezierCurveTo(-18, -96, -6, -88, -14, -80);
  g.bezierCurveTo(-34, -66, -26, -42, -6, -34);
  g.fill();
  // Body and belly.
  g.fillStyle = FUR;
  g.beginPath();
  g.ellipse(4, -30, 20, 28, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = BELLY;
  g.beginPath();
  g.ellipse(9, -26, 12, 19, 0, 0, Math.PI * 2);
  g.fill();
  // Feet.
  g.fillStyle = FUR_DARK;
  for (const fx of [-6, 14]) {
    g.beginPath();
    g.ellipse(fx, -3, 9, 4.5, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Head.
  g.fillStyle = FUR;
  g.beginPath();
  g.ellipse(10, -66, 19, 17, 0, 0, Math.PI * 2);
  g.fill();
  // Ears with tufts.
  for (const [ex, tilt] of [
    [-2, -0.35],
    [18, 0.25],
  ] as const) {
    g.save();
    g.translate(ex, -80);
    g.rotate(tilt);
    g.fillStyle = FUR;
    g.beginPath();
    g.ellipse(0, -6, 6, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = FUR_DARK;
    g.beginPath();
    g.ellipse(0, -14, 3, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // Muzzle, eye, nose and cheek.
  g.fillStyle = BELLY;
  g.beginPath();
  g.ellipse(20, -60, 10, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(14, -70, 3.2, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(15.2, -71.4, 1.2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(28, -62, 3, 2.4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(232, 120, 110, 0.45)';
  g.beginPath();
  g.ellipse(8, -60, 4.5, 3, 0, 0, Math.PI * 2);
  g.fill();
  // Paws: one holds an acorn, the other waves.
  g.fillStyle = FUR_DARK;
  g.beginPath();
  g.ellipse(18, -38, 5, 4, 0, 0, Math.PI * 2);
  g.fill();
  acorn(g, 22, -44, 7);
  g.save();
  g.translate(-6, -44);
  g.rotate(-0.6 - wave * 0.5);
  g.fillStyle = FUR;
  g.beginPath();
  g.ellipse(0, -8, 4.5, 10, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.restore();
}

export function acorn(g: CanvasRenderingContext2D, x: number, y: number, r: number, gold = false): void {
  g.fillStyle = gold ? '#f2c443' : '#b8743a';
  g.beginPath();
  g.ellipse(x, y + r * 0.25, r * 0.72, r * 0.85, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = gold ? '#b8862a' : '#6e4826';
  g.beginPath();
  g.ellipse(x, y - r * 0.28, r * 0.86, r * 0.45, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = gold ? '#b8862a' : '#6e4826';
  g.lineWidth = Math.max(1.2, r * 0.18);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y - r * 0.6);
  g.lineTo(x + r * 0.15, y - r * 0.95);
  g.stroke();
  g.fillStyle = 'rgba(255, 246, 220, 0.6)';
  g.beginPath();
  g.ellipse(x - r * 0.25, y + r * 0.2, r * 0.14, r * 0.26, 0, 0, Math.PI * 2);
  g.fill();
}

/** The great acorn tree with Dami at its foot, in the 192x206 CLIMB_ART box (feet line at y=196). */
export function paintAcornTree(g: CanvasRenderingContext2D): void {
  // Ground shadow.
  g.fillStyle = 'rgba(40, 52, 30, 0.22)';
  g.beginPath();
  g.ellipse(96, 192, 80, 12, 0, 0, Math.PI * 2);
  g.fill();
  // Roots and trunk.
  g.fillStyle = '#7a5232';
  g.beginPath();
  g.moveTo(52, 192);
  g.quadraticCurveTo(70, 176, 72, 120);
  g.lineTo(72, 70);
  g.lineTo(120, 70);
  g.lineTo(120, 120);
  g.quadraticCurveTo(122, 176, 142, 192);
  g.quadraticCurveTo(96, 184, 52, 192);
  g.fill();
  g.strokeStyle = 'rgba(52, 33, 18, 0.45)';
  g.lineWidth = 2;
  for (const x of [84, 98, 110]) {
    g.beginPath();
    g.moveTo(x, 78);
    g.quadraticCurveTo(x + 3, 130, x - 2, 182);
    g.stroke();
  }
  // A hollow at the foot, with a little ladder of vines going up.
  g.fillStyle = '#3a2414';
  g.beginPath();
  g.ellipse(96, 160, 12, 17, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#5c9a3c';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(114, 182);
  g.bezierCurveTo(108, 150, 122, 120, 112, 80);
  g.stroke();
  g.fillStyle = '#7dbb52';
  for (const [x, y] of [
    [111, 168],
    [117, 140],
    [114, 112],
    [113, 92],
  ] as const) {
    g.beginPath();
    g.ellipse(x + 4, y, 4.5, 2.6, -0.5, 0, Math.PI * 2);
    g.fill();
  }
  // Leafy crown in three layers.
  for (const [color, puffs] of [
    [
      '#3f6b2c',
      [
        [56, 66, 40],
        [136, 66, 40],
        [96, 50, 50],
      ],
    ],
    [
      '#56883a',
      [
        [64, 54, 32],
        [128, 54, 32],
        [96, 36, 40],
      ],
    ],
    [
      '#74a84b',
      [
        [78, 34, 20],
        [114, 30, 22],
        [96, 22, 18],
      ],
    ],
  ] as const) {
    g.fillStyle = color;
    for (const [x, y, r] of puffs) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Acorns hanging in the leaves; a golden one at the very top.
  for (const [x, y] of [
    [60, 74],
    [132, 80],
    [80, 58],
    [118, 52],
  ] as const)
    acorn(g, x, y, 6);
  acorn(g, 96, 12, 8, true);
  // Dami waits at the foot, facing the path.
  paintSquirrel(g, 52, 194, 52, 1, 0.6);
  // A speech mark so the squirrel reads as someone to talk to.
  g.fillStyle = '#fff8e8';
  g.beginPath();
  g.roundRect(26, 116, 22, 18, 7);
  g.fill();
  g.beginPath();
  g.moveTo(36, 133);
  g.lineTo(42, 140);
  g.lineTo(42, 132);
  g.fill();
  g.fillStyle = '#c77d3e';
  g.font = 'bold 14px sans-serif';
  g.textAlign = 'center';
  g.fillText('!', 37, 130);
}
