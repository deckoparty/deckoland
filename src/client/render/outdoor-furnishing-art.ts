type Brush = CanvasRenderingContext2D;
type Painter = (g: Brush, lit: boolean, time: number) => void;

export interface OutdoorFurnishingPaintOptions {
  /** Already-rotated world footprint in pixels. Each axis defaults to 32 and is clamped to 1–256. */
  width?: number;
  height?: number;
  /** Clockwise quarter turns, viewed from above. */
  rotation?: number;
  /** Draw a translucent placement ghost. */
  preview?: boolean;
  /** Animation time in milliseconds. Omit for a still frame. */
  time?: number;
  /** Illuminate the streetlamp, lantern or campfire. Defaults to false. */
  lit?: boolean;
  /** Snow on the exposed treads of the hillside stairs. */
  snow?: boolean;
}

// Local coordinates: 32 px footprint, x=0 at center, y=0 at the front ground contact.
// A warm face, a shaded return and a light top edge do most of the material work.
const wood = '#a97850';
const bark = '#684b39';
const oak = '#d3a574';
const iron = '#495b53';
const sage = '#7a8977';
const moss = '#617a53';
const leaf = '#8da86b';
const linen = '#ead8ae';
const paper = '#f4e7c7';
const clay = '#b66850';
const rust = '#85483f';
const teal = '#548987';
const pool = '#8fbdb2';
const stone = '#a39b8a';
const mortar = '#726b61';
const ochre = '#d7a45f';

// Cache immutable paths, not drawn images. Path2D also leaves the caller's current path intact.
const paths = new Map<string, Path2D>();
function path(d: string): Path2D {
  let p = paths.get(d);
  if (!p) {
    p = new Path2D(d);
    paths.set(d, p);
  }
  return p;
}

function fill(g: Brush, color: string, d: string): void {
  g.fillStyle = color;
  g.fill(path(d));
}

function line(g: Brush, color: string, width: number, d: string): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke(path(d));
}

function rect(g: Brush, color: string, x: number, y: number, w: number, h: number): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function oval(g: Brush, color: string, x: number, y: number, rx: number, ry: number): void {
  const circle = path('M1 0a1 1 0 1 0-2 0a1 1 0 1 0 2 0Z');
  g.save();
  try {
    g.translate(x, y);
    g.scale(rx, ry);
    g.fillStyle = color;
    g.fill(circle);
  } finally {
    g.restore();
  }
}

function glow(g: Brush, x: number, y: number, radius: number, warmth: number): void {
  const halo = g.createRadialGradient(x, y, 0, x, y, radius);
  halo.addColorStop(0, `rgba(250, 182, 85, ${warmth})`);
  halo.addColorStop(1, 'rgba(250, 182, 85, 0)');
  g.fillStyle = halo;
  g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

const connectors = {
  'wood-stairs': ['#d5af7e', '#a47952', '#896444', '#f2d7a2'],
  'stone-stairs': ['#c4bdab', stone, mortar, '#e0d5bc'],
  ramp: [oak, wood, bark, '#e2bd89'],
} as const;

type ConnectorKind = keyof typeof connectors;
type Plane = readonly [paint: 0 | 1 | 2 | 3 | 'shadow', shape: Path2D];
type PlanPoint = readonly [run: number, across: number, lift: number];
const connectorPlanes: (readonly Plane[] | undefined)[] = [];

function connectorGeometry(turn: number, ramp: boolean): readonly Plane[] {
  const key = turn + (ramp ? 4 : 0);
  const cached = connectorPlanes[key];
  if (cached) return cached;
  const planes: Plane[] = [];
  // Project the ground rectangle first, and then lift its surfaces vertically.
  // The long axis runs from the low cell toward N/E/S/W; a normalized footprint is 32 × 32.
  const side = turn === 1 || turn === 3;
  const rise = ramp ? (side ? 13 : 6.5) : turn === 2 ? 5 : 10;
  function plane(paint: Plane[0], ...points: PlanPoint[]): void {
    const shape = new Path2D();
    for (const [i, [t, u, z]] of points.entries()) {
      const px = turn === 0 ? u : turn === 1 ? t : turn === 2 ? 1 - u : 1 - t;
      const py = turn === 0 ? 1 - t : turn === 1 ? u : turn === 2 ? t : 1 - u;
      // Narrow the far end slightly. The exposed side always drops down the
      // screen, even when the player climbs east or west.
      const x = (px - 0.5) * 32 * (ramp || side ? 1 : 0.83 + 0.17 * py);
      const y = (py - 1) * 32 - z * rise;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    planes.push([paint, shape]);
  }

  const low = 0.035;
  const high = 0.965;
  const left = ramp ? 0.045 : 0.02;
  const right = 1 - left;
  const cheek = turn === 2 || turn === 3 ? left : right;
  plane('shadow', [0, 0.02, -0.12], [1, 0.02, -0.12], [1, 0.98, -0.12], [0, 0.98, -0.12]);

  if (ramp) {
    plane(2, [low, cheek, 0], [high, cheek, 0], [high, cheek, 1], [low, cheek, 0.06]);
    if (turn === 2) plane(2, [high, left, 0], [high, right, 0], [high, right, 1], [high, left, 1]);
    const boards = 7;
    for (let i = 0; i < boards; i++) {
      const a = i / boards;
      const b = (i + 1) / boards;
      const start = low + a * (high - low);
      const end = low + b * (high - low);
      const z0 = 0.06 + a * 0.94;
      const z1 = 0.06 + b * 0.94;
      plane(i % 2 ? 1 : 0, [start, left, z0], [start, right, z0], [end, right, z1], [end, left, z1]);
    }
    plane(3, [low, left, 0.09], [low, left + 0.07, 0.09], [high, left + 0.07, 1.03], [high, left, 1.03]);
    plane(3, [low, right - 0.07, 0.09], [low, right, 0.09], [high, right, 1.03], [high, right - 0.07, 1.03]);
  } else {
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const step = turn === 0 ? steps - 1 - i : i;
      const start = low + (step / steps) * (high - low);
      const end = low + ((step + 1) / steps) * (high - low);
      const z = (step + 1) / steps;
      plane(2, [start, cheek, 0], [end, cheek, 0], [end, cheek, z], [start, cheek, z]);
      const faceAt = turn === 2 ? end : start;
      if (turn !== 2 || step === steps - 1) {
        const bottom = turn === 2 ? 0 : z - 1 / steps;
        plane(1, [faceAt, left, bottom], [faceAt, right, bottom], [faceAt, right, z], [faceAt, left, z]);
      }
      plane(0, [start, left, z], [start, right, z], [end, right, z], [end, left, z]);
      // On the south-facing climb, put the groove inside the tread so the next step cannot cover it.
      const seam = turn === 2 ? end - 0.075 : start;
      const edge = seam + 0.037;
      plane(turn === 2 ? 1 : 3, [seam, left, z], [seam, right, z], [edge, right, z], [edge, left, z]);
    }
    // In profile, leave the silhouette of the far steps visible above the near stringer.
    for (const edge of side ? [turn === 1 ? 0.92 : 0] : [0, 0.92]) {
      const far = edge + 0.08;
      plane(2, [low, edge, 0], [low, far, 0], [low, far, 0.3], [low, edge, 0.3]);
      plane(1, [low, edge, 0.3], [low, far, 0.3], [high, far, 1.11], [high, edge, 1.11]);
      plane(0, [low, edge, 0.3], [low, edge + 0.05, 0.3], [high, edge + 0.05, 1.11], [high, edge, 1.11]);
    }
  }
  connectorPlanes[key] = planes;
  return planes;
}

const art = {
  'planter-box'(g) {
    fill(g, bark, 'M-15-8H10V0H-14ZM10-8 15-12 14-4 10 0Z');
    fill(g, wood, 'M-14-8H10V-2H-14Z');
    fill(g, oak, 'M-15-8H10L15-12H-10Z');
    fill(g, '#594c37', 'M-10-9H9L12-11H-7Z');
    fill(g, moss, 'M-10-10Q-13-17-7-15L-3-12Q-5-20 0-20L3-13Q8-19 12-16Q10-11 7-10Z');
    fill(g, leaf, 'M-9-12Q-12-16-8-16L-3-13 -4-13Q-3-19 0-19L2-14Q5-15 7-15L4-11Z');
  },
  'cliff-rail'(g) {
    fill(g, mortar, 'M-15-3H-9V0H-15ZM9-3H15V0H9Z');
    line(g, bark, 3.5, 'M-12-3V-19M0-4V-18M12-3V-19');
    line(g, wood, 3.5, 'M-14-14Q0-15 14-14M-14-20Q0-21 14-20');
    line(g, oak, 1.3, 'M-14-21Q0-22 14-21M-14-15Q0-16 14-15');
  },
  streetlamp(g, lit) {
    if (lit) glow(g, 5, -29, 13, 0.46);
    oval(g, iron, -4, -1, 5.4, 1.7);
    line(g, iron, 3, 'M-4-2V-30Q-4-37 3-37Q8-37 8-33');
    line(g, sage, 1, 'M-4.8-5V-29');
    fill(g, iron, 'M1-32H13L11-24H3Z');
    fill(g, lit ? '#ffe4a0' : '#babf9e', 'M3-31H11L10-26H4Z');
    line(g, iron, 1, 'M7-31V-26');
    fill(g, sage, 'M0-32 4-35H10L14-32Z');
  },
  'trail-marker'(g) {
    fill(g, bark, 'M-4-30H1V0L-4-1Z');
    rect(g, oak, -4, -30, 1.6, 28);
    fill(g, wood, 'M-12-22 10-24 15-20 10-15 -12-14Z');
    fill(g, oak, 'M-12-23 10-25 14-21 9-17 -12-15Z');
    fill(g, moss, 'M-5-19 -1-22 3-20 5-23 9-20Z');
    oval(g, bark, -9, -19, 0.9, 0.9);
  },
  'drink-vending'(g) {
    fill(g, rust, 'M-11-28 -6-33H11L14-30V-5L10 0H-11Z');
    fill(g, clay, 'M-11-28H10V-1H-11Z');
    fill(g, '#d58a70', 'M-11-28 -6-33H11L10-28Z');
    fill(g, paper, 'M-8-25H7V-14H-8Z');
    fill(g, '#3e5351', 'M-7-24H6V-15H-7Z');
    rect(g, pool, -6, -22, 2.5, 5);
    rect(g, linen, -2, -23, 2.5, 6);
    rect(g, '#ce8775', 2, -21, 2.5, 4);
    rect(g, rust, -6, -7, 9, 3);
    oval(g, linen, 6, -11, 1.2, 1.2);
  },
  'snack-cart'(g) {
    line(g, bark, 2, 'M-11-6V-27M11-5V-27M12-12 16-15');
    fill(g, wood, 'M-13-15H11V-5H-13Z');
    fill(g, bark, 'M11-15 15-17V-8L11-5Z');
    fill(g, oak, 'M-14-15H11L15-18H-10Z');
    fill(g, paper, 'M-10-10H2V-7H-10Z');
    oval(g, iron, -8, -4, 4, 4);
    oval(g, oak, -8, -4, 1.5, 1.5);
    oval(g, iron, 10, -3, 3, 3);
    fill(g, clay, 'M-15-24 -10-32H10L15-24V-21Q12-19 9-21Q6-19 3-21Q0-19-3-21Q-6-19-9-21Q-12-19-15-21Z');
    fill(g, linen, 'M-8-32H-4L-5-24V-21Q-7-19-9-21V-24ZM3-32H7L9-24V-21Q6-19 3-21Z');
  },
  'notice-board'(g) {
    line(g, bark, 3.1, 'M-10-1V-27M10-1V-27');
    fill(g, wood, 'M-13-26H13V-9H-13Z');
    fill(g, '#b69469', 'M-11-24H11V-11H-11Z');
    fill(g, paper, 'M-9-22 -1-23 0-13 -8-12Z');
    fill(g, '#d5dbb5', 'M2-21 9-20 8-14 1-15Z');
    line(g, wood, 0.9, 'M-7-18 -3-19M-7-16 -4-17M3-18 7-17');
    fill(g, iron, 'M-16-25 -11-31H11L16-25Z');
    fill(g, sage, 'M-16-26 -11-32H11L15-26Z');
  },
  fountain(g) {
    oval(g, mortar, 0, -6, 15, 6);
    oval(g, stone, 0, -9, 15, 6.7);
    oval(g, '#648d83', 0, -9, 12, 4.9);
    oval(g, pool, -0.5, -9, 10, 3.6);
    fill(g, stone, 'M-3-10 -2-20H2L3-10Q0-8-3-10Z');
    fill(g, '#d4c7ae', 'M-6-21Q0-18 6-21L4-18Q0-16-4-18Z');
    line(g, '#c8e2cb', 1.25, 'M0-21Q-1-28-5-23M1-21Q5-26 8-20M-4-20Q-7-16-7-12M5-20Q8-16 8-11');
  },
  'outdoor-table'(g) {
    line(g, bark, 2.5, 'M-7-2 -5-12M7 0 5-12M0-5V-14');
    oval(g, wood, 0, -13, 14, 6);
    oval(g, oak, 0, -15, 14, 5.5);
    fill(g, linen, 'M-9-16 0-20 9-16 0-11Z');
    oval(g, '#bfae8c', -2, -15, 3.5, 1.6);
    fill(g, teal, 'M-5-17Q-5-20-2-20Q1-20 1-17L0-15H-4Z');
    line(g, teal, 1, 'M0-18Q4-19 3-16L0-16');
    oval(g, paper, 5.5, -14.5, 2, 1.4);
  },
  'flower-display'(g) {
    line(g, bark, 2.8, 'M-10-1 -8-19H9L12-1M-10-6H11');
    fill(g, wood, 'M-13-10H13V-6H-13ZM-11-20H11V-17H-11Z');
    fill(g, oak, 'M-13-10H13L11-12H-11ZM-11-21H11V-19H-11Z');
    fill(g, clay, 'M-11-15H-4L-5-10H-10ZM3-16H11L10-10H4ZM-4-26H5L4-21H-3Z');
    fill(g, moss, 'M-8-14 -11-20 -8-19 -6-22 -5-15ZM7-15 3-21 7-20 11-23 10-16ZM0-25 -4-30 0-29 3-34 4-26Z');
    oval(g, '#d38c88', -8, -20, 2.6, 2);
    oval(g, linen, 7, -22, 2.9, 2.3);
    oval(g, '#d5a0a4', 1, -31, 3, 2.3);
  },
  slide(g) {
    line(g, iron, 2.2, 'M-14-1 -10-25V-30Q-10-32-7-32M-6-7 -3-25V-30Q-3-32 0-32M-13-8 -6-11M-12-15 -5-17M-11-21 -4-23');
    fill(g, rust, 'M-9-25 -2-28Q1-11 10-8L16-7V-2Q6 0 1-5Q-6-12-9-25Z');
    fill(g, clay, 'M-9-25 -2-28Q1-11 10-8L16-7 13-4Q5-3 0-9Z');
    line(g, '#dda18a', 1.6, 'M-2-28Q2-13 9-9L15-8');
  },
  swing(g) {
    line(g, bark, 2.6, 'M-15-1 -10-29 -6-4M7-3 11-29 15-1');
    line(g, oak, 3.2, 'M-12-29H13');
    line(g, iron, 1.2, 'M-5-28 -4-10M5-28 6-10');
    fill(g, wood, 'M-6-10H7L9-7 8-5H-5L-7-8Z');
    fill(g, linen, 'M-6-10H7L9-7H-5Z');
  },
  seesaw(g) {
    fill(g, iron, 'M-6-1 -2-11H3L7-1Z');
    fill(g, sage, 'M-6-1 -2-11H1L-1-1Z');
    line(g, rust, 3.7, 'M-14-7 14-16');
    line(g, clay, 2.3, 'M-14-8 14-17');
    line(g, ochre, 2.7, 'M-15-8 -10-10M10-16 15-18');
    line(g, iron, 1.35, 'M-9-10 -10-14 -7-15M8-15 7-19 10-20');
    oval(g, oak, 0.2, -9.7, 1.5, 1.5);
  },
  sandbox(g) {
    fill(g, bark, 'M-15-8H9V0H-15ZM9-8 15-14 15-7 9 0Z');
    fill(g, oak, 'M-15-8H9L15-14 -8-16Z');
    fill(g, '#ead09a', 'M-11-8.5 8-8.5 11-13 -7-14Z');
    fill(g, '#c7a777', 'M-8-14 11-13 9-12 -8-12Z');
    fill(g, clay, 'M1-14H7L6-9H2Z');
    oval(g, '#d2936f', 4, -14, 3.2, 1.2);
    line(g, moss, 1.4, 'M-7-10 -3-13');
  },
  'spring-rider'(g) {
    oval(g, mortar, 0, -1, 6.7, 1.7);
    line(g, iron, 2, 'M-2-2Q7-3 2-5Q-8-5-3-7Q7-8 2-10Q-7-10-3-12');
    fill(g, teal, 'M-10-14 -12-22 -7-18 -1-22 3-29Q7-32 10-27L13-24 12-21 7-21Q7-14 2-12H-5Z');
    fill(g, pool, 'M-8-17 -2-19 3-28Q6-31 9-28L12-25 6-25 3-20 1-17Z');
    line(g, oak, 2.1, 'M-6-19H0M2-24 5-23');
    oval(g, iron, 8.5, -26.2, 0.9, 0.9);
  },
  'fishing-platform'(g) {
    line(g, bark, 2.8, 'M-11-1V-11M8 0V-10M14-6V-16');
    fill(g, bark, 'M-15-8H9V-4H-15ZM9-8 15-17V-12L9-4Z');
    fill(g, wood, 'M-15-8H9L15-17H-9Z');
    line(g, oak, 1.2, 'M-13-10H9M-11-13H11M-9-16H13');
    line(g, bark, 2.7, 'M-8-16V-24M12-16V-24');
    line(g, linen, 1.3, 'M-8-22Q2-18 12-22');
    fill(g, teal, 'M3-14H8L7-9H4Z');
    oval(g, pool, 5.5, -14, 2.5, 1);
  },
  parasol(g) {
    oval(g, mortar, 0, -1, 6, 1.7);
    line(g, wood, 2.1, 'M0-1V-31');
    fill(g, clay, 'M-16-20Q-11-29 0-33Q11-29 16-20Q13-18 8-19Q4-17 0-19Q-5-17-9-19Q-13-18-16-20Z');
    fill(g, linen, 'M-16-20Q-10-29 0-33Q-5-27-8-20Q-13-18-16-20ZM0-19V-33Q6-28 8-19Q4-17 0-19Z');
    oval(g, bark, 0, -33, 1.25, 1.25);
  },
  hammock(g) {
    line(g, bark, 3.5, 'M-13-1 -14-23M13-1 14-23');
    line(g, oak, 1, 'M-14.8-5 -15.1-22M12.5-5 13.2-22');
    line(g, linen, 1.4, 'M-14-22 -10-15M14-22 10-15');
    fill(g, teal, 'M-11-16Q0-7 11-16Q9-7 2-5Q-8-5-11-16Z');
    fill(g, pool, 'M-11-16Q0-9 11-16Q6-10 0-9Q-7-10-11-16Z');
    line(g, linen, 1.2, 'M-8-12Q1-5 8-11');
  },
  'fish-crate'(g) {
    fill(g, bark, 'M-14-9H10V0H-14ZM10-9 14-14V-5L10 0Z');
    fill(g, wood, 'M-14-9H10V-2H-14Z');
    fill(g, '#6d6954', 'M-14-9H10L14-14H-10Z');
    fill(g, '#a8c3bc', 'M-8-11Q-4-18 4-15L8-18 8-13 4-14Q0-10-8-11ZM-2-10Q2-14 8-12L11-15 12-11 9-10Z');
    oval(g, iron, -4.2, -13.2, 0.8, 0.8);
    line(g, oak, 1.6, 'M-14-9H10L14-14M-14-5H10');
  },
  'gear-rack'(g) {
    line(g, bark, 2.6, 'M-11-1V-28M11-1V-28');
    line(g, oak, 2.8, 'M-13-26H13M-13-7H13');
    line(g, '#7c6652', 1.4, 'M-9-2 2-31M-5-2 5-29');
    oval(g, iron, -5, -11, 1.8, 1.7);
    line(g, iron, 1.25, 'M8-26V-16');
    fill(g, teal, 'M3-17H12L11-8H4Z');
    oval(g, pool, 7.5, -17, 4.5, 1.6);
    line(g, linen, 1.1, 'M3-16Q8-12 12-16');
  },
  'buoy-decor'(g) {
    fill(g, bark, 'M-12-4H9L14-8V-4L9 0H-12Z');
    fill(g, oak, 'M-12-4H9L14-8H-7Z');
    line(g, bark, 1.4, 'M1-19Q-2-26 2-26Q6-26 5-20');
    fill(g, rust, 'M-7-9Q-9-14-4-19L-1-22H6L9-17Q12-11 7-7Q-1-4-7-9Z');
    fill(g, clay, 'M-7-11Q-8-15-4-19L-1-22H5L8-17Q9-12 5-9Q-2-7-7-11Z');
    fill(g, linen, 'M-8-13Q0-9 9-14L9-17Q0-13-7-16Z');
    line(g, linen, 1.3, 'M-8-5Q-15-8-11-12Q-8-13-6-10');
  },
  'vine-arch'(g) {
    line(g, bark, 3.4, 'M-12 0V-21Q-12-33 0-34Q12-33 12-21V0');
    line(g, oak, 1.4, 'M-12.8-3V-21Q-12.8-33 0-34Q10-33 11-23V-3');
    fill(
      g,
      moss,
      'M-15-12Q-17-20-13-23Q-16-27-10-30Q-9-36-3-34Q1-38 6-34Q12-35 13-29Q17-25 14-20L12-18Q10-27 5-29Q0-32-5-29Q-10-27-10-19L-12-15Z',
    );
    fill(g, leaf, 'M-13-23Q-14-28-9-29Q-9-34-5-33Q-2-37 3-34L7-32Q0-33-5-30Q-10-28-13-23ZM12-27Q15-25 13-22L10-26Z');
    oval(g, '#ce948e', -9, -28, 1.8, 1.7);
    oval(g, linen, 6, -33, 1.7, 1.5);
    oval(g, '#ce948e', 12.5, -24, 1.7, 1.6);
  },
  clothesline(g) {
    line(g, bark, 2.6, 'M-14-1V-27M14-1V-27');
    line(g, oak, 1, 'M-14.6-3V-27M13.4-3V-27');
    line(g, '#e4d0a3', 1.2, 'M-14-25Q0-20 14-25');
    fill(g, '#c17a69', 'M-10-24 -7-23 -5-22 -3-23 0-21 -2-17 -4-18 -4-12 -11-13 -10-19 -12-20Z');
    fill(g, linen, 'M2-22 10-24 11-11 3-10Z');
    line(g, '#a69978', 1, 'M3-13 10-14');
    rect(g, oak, 2, -24, 1.3, 3.4);
    rect(g, oak, 9, -25, 1.3, 3.4);
  },
  'rain-barrel'(g) {
    fill(g, bark, 'M-11-19Q-13-11-9-3Q0 3 9-3Q13-11 11-19Z');
    fill(g, wood, 'M-11-19Q-12-10-9-3Q-4 0 4-1Q7-9 6-19Z');
    line(g, oak, 1, 'M-6-17Q-8-9-5-3M0-17Q-1-8 0-2');
    line(g, iron, 2.8, 'M-11-14Q0-9 11-14M-10-6Q0-2 10-6');
    oval(g, oak, 0, -19, 11.5, 4);
    oval(g, teal, 0, -19.5, 8.5, 2.5);
    line(g, pool, 0.85, 'M-5-19 0-18.7 4-19');
    line(g, '#a4afa5', 2.1, 'M6-8H10V-5');
  },
  'bird-feeder'(g) {
    oval(g, mortar, 0, -1, 5.5, 1.7);
    line(g, bark, 2.5, 'M0-2V-22M-6-22V-29M6-22V-29');
    fill(g, oak, 'M-9-22H8L11-25H-6Z');
    fill(g, wood, 'M-9-22H8V-19H-9Z');
    fill(g, clay, 'M-13-28 0-38 13-28Z');
    fill(g, rust, 'M0-38 13-28H6Z');
    fill(g, '#d18a71', 'M-13-28 0-38 -5-28Z');
    oval(g, '#ae7d53', -3, -23.5, 1.5, 0.8);
    oval(g, '#ae7d53', 2, -23.5, 1.3, 0.8);
  },
  'folding-chair'(g) {
    line(g, bark, 2.2, 'M-10 0 -4-14 6-2M1-1 8-16 13-3');
    line(g, oak, 2, 'M-7-11 -8-27M7-13 9-29');
    fill(g, teal, 'M-8-26 9-28 7-17 -7-15Z');
    fill(g, pool, 'M-8-26 9-28 9-25 -8-23Z');
    fill(g, linen, 'M-7-15 8-16 12-11 -3-9Z');
    fill(g, '#ad9a76', 'M-3-9 12-11 11-8 -4-7Z');
    oval(g, oak, 0, -7, 1, 1);
  },
  'picnic-basket'(g) {
    line(g, bark, 2.3, 'M-7-11V-18Q-7-24 0-24Q8-24 8-17V-12');
    line(g, oak, 1.15, 'M-7-12V-17Q-7-23 0-23Q7-23 7-17V-13');
    fill(g, wood, 'M-13-11H13L11-2Q0 2-11-2Z');
    fill(g, oak, 'M-13-11H13L9-6Q0-3-11-6Z');
    oval(g, linen, 0, -12, 13.5, 4.1);
    line(g, '#b88a5d', 1, 'M-11-12Q0-9 11-12M-8-7V-3M-3-7V-2M3-7V-2M8-7V-3');
    fill(g, clay, 'M-7-15 -1-14 -3-8 -8-9Z');
  },
  grill(g) {
    line(g, iron, 2, 'M-8-1 -6-12M7-1 5-12M0-3V-10');
    fill(g, rust, 'M-13-15H13Q11-5 0-5Q-11-5-13-15Z');
    fill(g, clay, 'M-13-15H6Q4-7-4-7Q-11-9-13-15Z');
    oval(g, iron, 0, -15, 13, 5);
    oval(g, '#383f38', 0, -15, 11, 3.5);
    line(g, '#adb1a1', 1, 'M-9-16H9M-10-14H10M-6-18 -3-12M0-18 3-12M5-18 8-13');
    line(g, oak, 2.3, 'M12-14 16-15');
  },
  lantern(g, lit) {
    if (lit) glow(g, 0, -12, 17, 0.5);
    line(g, iron, 1.7, 'M-4-24Q-4-29 0-29Q4-29 4-24');
    fill(g, iron, 'M-7-22H7L6-4 9-2V0H-9V-2L-6-4Z');
    fill(g, lit ? '#ffd691' : '#caaf81', 'M-5-20H5L4-5H-4Z');
    fill(g, lit ? '#fff0b9' : '#e7d2a8', 'M-5-20H1V-5H-4Z');
    line(g, iron, 1.5, 'M0-21V-4');
    fill(g, sage, 'M-9-21 -5-25H5L9-21ZM-8-2H8V-4H-8Z');
  },
  'small-campfire'(g, lit, time) {
    if (lit) glow(g, 0, -7, 16, 0.47);
    oval(g, '#665e50', 0, -4, 14, 5);
    oval(g, '#4c443b', 0, -5, 10.5, 3.1);
    line(g, bark, 3.3, 'M-7-7 7-3M-7-3 7-7');
    line(g, oak, 2.6, 'M-6-7 6-4M-6-4 6-7');
    if (lit) {
      g.save();
      try {
        g.translate(0, -6);
        g.scale(1, 1 + 0.075 * Math.sin(time * 0.009));
        fill(g, '#cf7850', 'M-7 0Q-9-5-5-10Q-4-5-2-7Q-2-13 2-17Q1-10 5-9Q9-5 7 0Q0 3-7 0Z');
        fill(g, '#f3b16a', 'M-4 0Q-6-3-2-7Q-1-4 0-5Q2-9 2-10Q6-5 4 0Q0 2-4 0Z');
        fill(g, '#f9d892', 'M-2 0Q-3-2 1-5Q3-2 2 0Z');
      } finally {
        g.restore();
      }
    }
    fill(
      g,
      stone,
      'M-14-4 -12-7 -9-6 -9-3 -12-2ZM-8-2 -6-4 -3-3 -3 0 -7 0ZM0-2 4-3 7-2 6 0H1ZM8-4 11-6 14-5 13-2 10-2Z',
    );
  },
} satisfies Record<string, Painter>;

export type OutdoorFurnishingKind = keyof typeof art | ConnectorKind;

function isConnector(kind: string): kind is ConnectorKind {
  return Object.hasOwn(connectors, kind);
}

function isKind(kind: string): kind is OutdoorFurnishingKind {
  return Object.hasOwn(art, kind) || isConnector(kind);
}

function dimension(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? Math.max(1, Math.min(value, 256)) : 32;
}

/** Paint at the bottom center of the rotated footprint. Its NW corner is (x - width/2, y - height).
 * For connectors, the low cell is opposite the high neighbor in direction N/E/S/W for turns 0/1/2/3.
 * Pass raw art IDs, including `lantern` (not the public route `outdoor:lantern`).
 */
export function paintOutdoorFurnishing(
  g: Brush,
  kind: string,
  x: number,
  y: number,
  options?: OutdoorFurnishingPaintOptions,
): boolean {
  if (!isKind(kind)) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
  const w = dimension(options?.width);
  const h = dimension(options?.height);
  const rotation = options?.rotation ?? 0;
  const turn = Number.isFinite(rotation) ? Math.trunc(rotation) & 3 : 0;
  const side = (turn & 1) !== 0;
  const sx = w / 32;
  const sy = Math.min(w, h) / 32;
  const time = options?.time;

  g.save();
  try {
    g.translate(x, y);
    if (options?.preview) g.globalAlpha *= 0.48;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.setLineDash([]);
    if (isConnector(kind)) {
      const colors = options?.snow ? (['#e1e5dc', '#a69480', '#807669', '#ffffff'] as const) : connectors[kind];
      g.scale(sx, h / 32);
      for (const [tone, shape] of connectorGeometry(turn, kind === 'ramp')) {
        g.fillStyle = tone === 'shadow' ? 'rgba(48, 43, 31, 0.19)' : colors[tone];
        g.fill(shape);
      }
      return true;
    }
    oval(g, 'rgba(48, 43, 31, 0.19)', 0, -0.6 * sy, 13 * sx, 2.5 * sy);
    oval(g, 'rgba(48, 43, 31, 0.16)', 0, -0.9 * sy, 8.5 * sx, 1.35 * sy);
    // Keep upright props upright; side views foreshorten the face, not the world footprint.
    g.transform((turn < 2 ? 1 : -1) * sx * (side ? 0.8 : 1), side ? (turn === 1 ? -0.12 : 0.12) * sy : 0, 0, sy, 0, 0);
    art[kind](g, options?.lit === true, time !== undefined && Number.isFinite(time) ? time : 0);
  } finally {
    g.restore();
  }
  return true;
}

const thumbnails = new Map<OutdoorFurnishingKind, string>();
// At turn zero, omitted props are 1×1; connectors are 1×2.
const thumbnailFootprints: Partial<Record<OutdoorFurnishingKind, readonly [columns: number, rows: number]>> = {
  'cliff-rail': [2, 1],
  'snack-cart': [2, 1],
  'notice-board': [2, 1],
  fountain: [2, 2],
  'outdoor-table': [2, 1],
  'flower-display': [2, 1],
  slide: [2, 2],
  swing: [2, 1],
  seesaw: [2, 1],
  sandbox: [2, 2],
  'fishing-platform': [2, 1],
  hammock: [2, 1],
  'gear-rack': [2, 1],
  'planter-box': [2, 1],
  'vine-arch': [2, 1],
  clothesline: [2, 1],
};

/** PNG data URL with a transparent background; suitable for 32–40 px display. */
export function outdoorFurnishingThumbnail(kind: string): string | null {
  if (!isKind(kind)) return null;
  const cached = thumbnails.get(kind);
  if (cached !== undefined) return cached;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 80;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.scale(2, 2);
  const [cols, rows] = isConnector(kind) ? [1, 2] : (thumbnailFootprints[kind] ?? [1, 1]);
  const w = cols * 44;
  const h = rows * 36;
  const fit = Math.min(34 / w, 30 / h);
  const lit = kind === 'small-campfire';
  paintOutdoorFurnishing(g, kind, 20, lit || cols > rows ? 28 : 36, {
    width: w * fit,
    height: h * fit,
    lit,
  });
  const url = canvas.toDataURL('image/png');
  const prefix = 'data:image/png;base64,';
  if (!url.startsWith(prefix) || url.length === prefix.length) return null;
  thumbnails.set(kind, url);
  return url;
}
