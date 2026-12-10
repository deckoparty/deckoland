// A shoreline coconut palm. World-art space only: transparent ground and a
// diffuse foot contact allow the same sprite to sit on sand or dry grass.
type XY = readonly [number, number];
const WIDTH = 112;
const HEIGHT = 135;

function seedUnit(seed: number): number {
  let value = seed | 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return ((value ^ (value >>> 15)) >>> 0) / 0x100000000;
}

function cubic(t: number, a: number, b: number, c: number, d: number): number {
  const q = 1 - t;
  return q ** 3 * a + 3 * q * q * t * b + 3 * q * t * t * c + t ** 3 * d;
}

function ellipse(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: CanvasGradient | string,
  angle = 0,
): void {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  g.fill();
}

function paintTrunk(g: CanvasRenderingContext2D, crownX: number, crownY: number, lean: number): void {
  const stem = (t: number): [number, number] => [
    cubic(t, 56, 56 + lean * 0.2, crownX - 5.5, crownX),
    cubic(t, 114.5, 87, 57, crownY),
  ];
  const radius = (t: number) => 2.8 + (1 - t) * 1.5 + (1 - t) ** 12 * 2.25;
  const wall = (t: number, side: number): [number, number] => {
    const [x, y] = stem(t);
    return [x + radius(t) * side, y + side * (0.5 + t * 0.75)];
  };
  g.beginPath();
  g.moveTo(...wall(0, -1));
  for (let i = 1; i <= 20; i++) g.lineTo(...wall(i / 20, -1));
  for (let i = 20; i >= 0; i--) g.lineTo(...wall(i / 20, 1));
  g.quadraticCurveTo(56, 117, ...wall(0, -1));
  g.closePath();
  const surface = g.createLinearGradient(46, 94, 62, 101);
  surface.addColorStop(0, '#a27c55');
  surface.addColorStop(0.34, '#c9a779');
  surface.addColorStop(0.58, '#b99061');
  surface.addColorStop(1, '#8e6749');
  g.fillStyle = surface;
  g.fill();
  g.save();
  g.clip();
  g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const t = 0.058 + i * 0.075;
    const [x, y] = stem(t);
    const r = radius(t);
    g.strokeStyle = '#805e468c';
    g.lineWidth = i % 3 === 1 ? 1.15 : 0.74;
    g.beginPath();
    g.moveTo(x - r * 1.09, y - 1.6);
    g.quadraticCurveTo(x - r * 0.22, y + 1.55, x + r * 1.05, y + 0.05);
    g.stroke();
    g.strokeStyle = '#f0c7988c';
    g.lineWidth = 0.58;
    g.beginPath();
    g.moveTo(x - r * 0.78, y - 2.35);
    g.quadraticCurveTo(x - r * 0.47, y - 0.8, x + r * 0.54, y - 0.38);
    g.stroke();
  }
  g.restore();
}

type Fan = { tip: XY; shoulder: XY; breadth: number; palette: readonly [string, string, string] };
const FANS: readonly Fan[] = [
  { tip: [59, 5], shoulder: [45, 8], breadth: 6.1, palette: ['#a0ae6e', '#809954', '#5c7948'] },
  { tip: [91, 14], shoulder: [75, 9], breadth: 7.4, palette: ['#9ead6b', '#7e9756', '#557449'] },
  { tip: [11, 25], shoulder: [25, 8], breadth: 8.6, palette: ['#aeb877', '#849d58', '#5b7b47'] },
  { tip: [106, 39], shoulder: [87, 21], breadth: 8.5, palette: ['#a1ad6d', '#7d9855', '#527348'] },
  { tip: [5, 48], shoulder: [19, 22], breadth: 9.5, palette: ['#adb877', '#87a15a', '#597747'] },
  { tip: [93, 63], shoulder: [78, 25], breadth: 9.3, palette: ['#a0ae6f', '#799654', '#4f7247'] },
  { tip: [16, 67], shoulder: [26, 29], breadth: 9.2, palette: ['#a5b470', '#83a05b', '#55764a'] },
  { tip: [60, 72], shoulder: [50, 47], breadth: 6.2, palette: ['#9da969', '#769452', '#4e6f47'] },
];

function frond(g: CanvasRenderingContext2D, root: XY, fan: Fan, seed: number): void {
  const variation = seedUnit(seed) - 0.5;
  const tx = fan.tip[0] + variation * 7;
  const ty = fan.tip[1] + (seedUnit(seed + 57) - 0.5) * 5.8;
  const sx = fan.shoulder[0] + variation * 3.4;
  const sy = fan.shoulder[1] + variation * 3.3;
  const size = fan.breadth * (0.92 + seedUnit(seed + 17) * 0.16);
  const blade = (t: number): [number, number] => {
    const q = 1 - t;
    return [q * q * root[0] + 2 * q * t * sx + t * t * tx, q * q * root[1] + 2 * q * t * sy + t * t * ty];
  };
  const edge = (t: number, side: number, divide = 1): [number, number] => {
    const [x, y] = blade(t);
    const dx = (1 - t) * (sx - root[0]) + t * (tx - sx);
    const dy = (1 - t) * (sy - root[1]) + t * (ty - sy);
    const len = Math.hypot(dx, dy) || 1;
    const span = Math.sin(t ** 0.68 * Math.PI) ** 1.06 * size * divide * (side < 0 ? 0.83 : 1.1);
    return [x - (dy / len) * span * side, y + (dx / len) * span * side];
  };

  // The long shape reads first. Small irregular nicks imply broad overlapping
  // leaflets without turning the foliage into a serrated silhouette.
  g.beginPath();
  g.moveTo(...root);
  for (let j = 1; j <= 14; j++) {
    const t = j / 14;
    const cut = j > 4 && j < 12 && j % 3 === 1;
    if (cut) g.lineTo(...edge(t - 0.023, -1, 0.79));
    g.lineTo(...edge(t, -1));
  }
  for (let j = 13; j > 0; j--) {
    const t = j / 14;
    const cut = j > 3 && j < 13 && j % 3 === 0;
    if (cut) g.lineTo(...edge(t + 0.025, 1, 0.68));
    g.lineTo(...edge(t, 1));
  }
  g.closePath();
  const [hx, hy] = blade(0.47);
  const pigment = g.createLinearGradient(hx - size * 0.5, hy - size * 1.05, hx + size * 0.32, hy + size * 0.95);
  pigment.addColorStop(0, fan.palette[0]);
  pigment.addColorStop(0.49, fan.palette[1]);
  pigment.addColorStop(1, fan.palette[2]);
  g.fillStyle = pigment;
  g.fill();

  g.save();
  g.clip();
  g.lineCap = 'round';
  g.lineWidth = 0.85;
  g.strokeStyle = '#dfe49b72';
  g.beginPath();
  g.moveTo(...blade(0.13));
  for (let j = 2; j < 13; j++) {
    const [x, y] = blade(j / 14);
    g.lineTo(x - 0.5, y - 0.58);
  }
  g.stroke();
  for (let j = 4; j < 11; j++) {
    const t = j / 14;
    const [x, y] = blade(t);
    const [ax, ay] = edge(t + 0.047, -1, 0.71);
    const [bx, by] = edge(t + 0.055, 1, 0.81);
    g.lineWidth = 0.62;
    g.strokeStyle = '#e6e7a734';
    g.beginPath();
    g.moveTo(x - 0.18, y - 0.32);
    g.lineTo(ax, ay);
    g.stroke();
    g.strokeStyle = '#355c412f';
    g.beginPath();
    g.moveTo(x + 0.24, y + 0.25);
    g.lineTo(bx, by);
    g.stroke();
  }
  g.restore();
}

function fruit(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, angle: number): void {
  const color = g.createRadialGradient(x - rx * 0.43, y - ry * 0.46, 0, x - rx * 0.17, y, ry * 1.1);
  color.addColorStop(0, '#b7aa76');
  color.addColorStop(0.52, '#948353');
  color.addColorStop(1, '#645d40');
  ellipse(g, x, y, rx, ry, color, angle);
  ellipse(g, x - 1.25, y - 2.1, rx * 0.43, 0.65, '#ded09a65', angle + 0.8);
}

/** Paint around the footing at approximately (0.50w, 0.85h). */
export function paintAPalm(g: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  g.save();
  g.scale(w / WIDTH, h / HEIGHT);
  const lean = (seedUnit(seed + 39) - 0.5) * 8.5;
  const crownX = 55.5 + lean;
  const crownY = 37.7 + (seedUnit(seed + 71) - 0.5) * 3.8;
  g.save();
  g.translate(59, 114.7);
  g.scale(1, 0.32);
  const contact = g.createRadialGradient(-2, -1, 4.5, 0, 0, 23.5);
  contact.addColorStop(0, '#55493649');
  contact.addColorStop(0.5, '#55493624');
  contact.addColorStop(1, '#55493600');
  ellipse(g, 0, 0, 24, 24, contact);
  g.restore();

  paintTrunk(g, crownX, crownY, lean);
  const root: XY = [crownX, crownY];
  for (let i = 0; i < FANS.length - 1; i++) frond(g, root, FANS[i]!, seed + 79 * i);
  ellipse(g, crownX - 0.15, crownY + 1.1, 6.2, 4.9, '#64804d');
  fruit(g, crownX - 3.1, crownY + 6.7, 3.55, 4.85, 0.4);
  fruit(g, crownX + 3.05, crownY + 6.1, 4.05, 4.5, -0.43);
  if (seedUnit(seed + 94) > 0.38) fruit(g, crownX + 0.45, crownY + 9.2, 3.2, 4.4, -0.15);
  frond(g, [crownX, crownY + 0.8], FANS[FANS.length - 1]!, seed + 641);
  g.restore();
}
