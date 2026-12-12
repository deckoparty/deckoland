// Front elevations in a 190 × 150 art box. All forms share the same footprint and projection.
import { DEFAULT_HOME_STYLE, HOME_STYLES, type HomeStyle } from '../../shared/house-style';

type Point = readonly [x: number, y: number];
type RoofColors = readonly [face: string, edge: string];

export const HOUSE_SHAPES = HOME_STYLES;
export type HouseShape = HomeStyle;

export const ROOFS = {
  original: ['#476f70', '#2d4e52'],
  coral: ['#d17352', '#8e433a'],
  mint: ['#60946c', '#3d675a'],
  blue: ['#577da0', '#394c6a'],
  plum: ['#ab7288', '#6d475f'],
} as const;

type Roof = keyof typeof ROOFS;
const SHAPE_ROOFS = { gable: 'original', shed: 'blue', split: 'coral', porch: 'original' } as const;
const SLOT_ROOFS: readonly Roof[] = ['original', 'mint', 'coral', 'blue', 'blue', 'original'];

export function houseRoof(slot: number, selection?: string, explicitShape?: HouseShape): Roof {
  if (selection && selection !== 'original' && Object.hasOwn(ROOFS, selection)) return selection as Roof;
  return explicitShape ? SHAPE_ROOFS[explicitShape] : (SLOT_ROOFS[slot] ?? 'original');
}

type Volume = {
  /** Front wall/roof junction, left to right. A middle point is a ridge. */
  profile: readonly [Point, Point, ...Point[]];
  wall: string;
  side: string;
  foot?: number;
  rise?: number;
  boards?: 'plinth' | 'wall';
  roof?: RoofColors;
};

const WIDTH = 190;
const HEIGHT = 150;
const FOUNDATION = 135;
const RETURN_X = 12;
const RETURN_Y = -17;
const EAVE = 6;
const FASCIA = 5;
const PLASTER = { wall: '#ffdfac', side: '#c38963' };
const TIMBER = { wall: '#c8a476', side: '#a98256' };
const OCCLUSION_INK = ['#000', '#000'] as const;

const MASSING = {
  gable: [
    {
      ...PLASTER,
      profile: [
        [25, 66],
        [82, 38],
        [154, 65],
      ],
      boards: 'plinth',
      rise: 5,
    },
  ],
  shed: [
    {
      wall: '#8b9c9e',
      side: '#697a7e',
      profile: [
        [25, 49],
        [154, 68],
      ],
      boards: 'wall',
    },
  ],
  split: [
    {
      wall: '#dba280',
      side: '#b78061',
      profile: [
        [33, 50],
        [154, 33],
      ],
      foot: 125,
    },
    {
      wall: '#dca481',
      side: '#b67d5f',
      profile: [
        [25, 76],
        [150, 72],
      ],
      rise: 5,
    },
  ],
  porch: [
    {
      ...PLASTER,
      profile: [
        [25, 65],
        [62, 39],
        [106, 65],
      ],
      boards: 'plinth',
      rise: 5,
    },
    {
      ...TIMBER,
      profile: [
        [96, 77],
        [154, 77],
      ],
      boards: 'wall',
      roof: ['#a7977f', '#82745f'],
    },
  ],
  shop: [
    {
      ...PLASTER,
      profile: [
        [25, 54],
        [154, 49],
      ],
      boards: 'plinth',
      rise: 3,
    },
  ],
} as const satisfies Record<HouseShape | 'shop', readonly Volume[]>;

export function houseShape(choice?: HouseShape, establishedLot?: number): HouseShape {
  if (choice && HOUSE_SHAPES.includes(choice)) return choice;
  return (establishedLot !== undefined && HOUSE_SHAPES[establishedLot % HOUSE_SHAPES.length]) || DEFAULT_HOME_STYLE;
}

function poly(g: CanvasRenderingContext2D, paint: string, points: readonly Point[]): void {
  g.fillStyle = paint;
  g.beginPath();
  g.moveTo(...points[0]!);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]!);
  g.closePath();
  g.fill();
}

function rect(g: CanvasRenderingContext2D, paint: string, x: number, y: number, w: number, h: number): void {
  g.fillStyle = paint;
  g.fillRect(x, y, w, h);
}

function edgePoint([x, y]: Point, [nx, ny]: Point, dx: number): Point {
  return [x + dx, y + (dx * (ny - y)) / (nx - x)];
}

/** Snow sits just inside each plane, leaving the fascia and ridge legible. */
function snowPlane(g: CanvasRenderingContext2D, a: Point, b: Point, dx: number, dy: number, ink: string): void {
  const [ax, ay] = edgePoint(a, b, 2);
  const [bx, by] = edgePoint(b, a, -2);
  poly(g, ink, [
    [ax + dx * 0.12, ay + dy * 0.12],
    [bx + dx * 0.12, by + dy * 0.12],
    [bx + dx * 0.98, by + dy * 0.98],
    [ax + dx * 0.98, ay + dy * 0.98],
  ]);
}

/** The snow overlay and facade use the very same projected roof planes. */
function paintVolume(g: CanvasRenderingContext2D, volume: Volume, colors?: RoofColors): void {
  const { profile, wall, side, foot = FOUNDATION, rise = 0, boards } = volume;
  const a = profile[0];
  const b = profile.at(-1)!;
  const left = a[0];
  const right = b[0];
  const backY = RETURN_Y - rise;
  const eaves = [edgePoint(a, profile[1], -EAVE), ...profile.slice(1, -1), edgePoint(b, profile.at(-2)!, EAVE)];
  if (colors) {
    poly(g, side, [b, [right + RETURN_X, b[1] + backY], [right + RETURN_X, foot + RETURN_Y], [right, foot]]);
    poly(g, wall, [...profile, [right, foot], [left, foot]]);
    const base = foot - 5;
    rect(g, '#a19780', left, base, right - left, 5);
    poly(g, '#867d68', [
      [right, base],
      [right + RETURN_X, base + RETURN_Y],
      [right + RETURN_X, foot + RETURN_Y],
      [right, foot],
    ]);
    if (boards) {
      // Plinth boards stop at the sill; full-height cladding follows the straight shed pitch.
      const boardTop = (x: number) => (boards === 'plinth' ? foot - 21 : edgePoint(a, b, x - left)[1]);
      if (boards === 'plinth') rect(g, TIMBER.wall, left, foot - 21, right - left, 17);
      for (let x = left + 11; x < right - 3; x += 12) {
        const y = boardTop(x);
        rect(g, '#40362c24', x, y, 1.15, base - y);
      }
    }
    for (let i = 1; i < profile.length; i++) {
      const [ax, ay] = profile[i - 1]!;
      const [bx, by] = profile[i]!;
      poly(g, '#55463724', [
        [ax, ay],
        [bx, by],
        [bx, by + 11],
        [ax, ay + 11],
      ]);
    }
  }
  for (let i = 1; i < eaves.length; i++) {
    const start = eaves[i - 1]!;
    const end = eaves[i]!;
    if (!colors) {
      snowPlane(g, start, end, RETURN_X, backY, i === 1 ? '#edf1e6' : '#d7e3df');
      continue;
    }
    const [face, edge] = volume.roof ?? colors;
    const back: Point = [end[0] + RETURN_X, end[1] + backY];
    const plane = [start, end, back, [start[0] + RETURN_X, start[1] + backY]] as const;
    poly(g, face, plane);
    if (i > 1) poly(g, '#22262124', plane);
    const count = Math.ceil((end[0] - start[0]) / 13);
    for (let j = 1; j < count; j++) {
      const [x, y] = edgePoint(start, end, ((end[0] - start[0]) * j) / count);
      poly(g, '#142b3836', [
        [x, y],
        [x + RETURN_X, y + backY],
        [x + RETURN_X + 1.4, y + backY],
        [x + 1.4, y],
      ]);
      poly(g, '#fffbcd36', [
        [x - 1.4, y],
        [x + RETURN_X - 1.4, y + backY],
        [x + RETURN_X, y + backY],
        [x, y],
      ]);
    }
    const band = (k: number, d: number, ink: string) => {
      const x = k * RETURN_X,
        y = k * backY;
      poly(g, ink, [
        [start[0] + x, start[1] + y],
        [end[0] + x, end[1] + y],
        [end[0] + x, end[1] + y + d],
        [start[0] + x, start[1] + y + d],
      ]);
    };
    band(0.95, 1.8, '#fffbd95e');
    band(0.45, 1.3, '#0a263833');
    band(0.06, 1, '#fafbd73b');
    poly(g, edge, [start, end, [end[0], end[1] + FASCIA], [start[0], start[1] + FASCIA]]);
    if (i === eaves.length - 1) poly(g, edge, [end, back, [back[0], back[1] + FASCIA], [end[0], end[1] + FASCIA]]);
  }
}

function paintWindow(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  rect(g, '#7e6b51', x - 3, y - 3, w + 6, h + 6);
  rect(g, '#92c5ba', x, y, w, h);
  rect(g, '#ffeb9b', x, y + h * 0.53, w, h * 0.47);
  poly(g, '#fff2cc', [
    [x, y],
    [x + 10, y],
    [x + 4, y + h * 0.6],
    [x + 7, y + h],
    [x, y + h],
  ]);
  poly(g, '#fff2cc', [
    [x + w, y],
    [x + w - 9, y],
    [x + w - 4, y + h * 0.6],
    [x + w - 6, y + h],
    [x + w, y + h],
  ]);
  rect(g, '#916039', x, y + h * 0.44, w, 2);
  rect(g, '#916039', x + w * 0.5 - 1.25, y, 2.5, h);
  rect(g, '#a26845', x - 5, y + h + 2, w + 10, 3.5);
  rect(g, '#ffd493', x - 5, y + h + 1, w + 10, 1.5);
}

function shutter(g: CanvasRenderingContext2D, x: number, y: number): void {
  rect(g, '#b88b47', x, y, 9, 28);
  rect(g, '#d9b169', x, y + 3, 9, 3);
  rect(g, '#d9b169', x, y + 21, 9, 3);
}

function entry(g: CanvasRenderingContext2D, door: number, shop = false): void {
  const top = shop ? 95 : 81;
  rect(g, '#735e47', door - 18.5, top, 37, FOUNDATION - top);
  rect(g, shop ? '#477f76' : '#b66740', door - 14.5, top + 4, 29, FOUNDATION - top - 4);
  for (let x = -8; x <= 8; x += 8) rect(g, '#572d2933', door + x, top + 4, 1.25, FOUNDATION - top - 5);
  rect(g, '#815439', door - 10, top + 6, 20, shop ? 14 : 18);
  rect(g, '#ffdf89', door - 8, top + 8, 16, shop ? 11 : 14);
  rect(g, '#99633e', door - 1, top + 8, 2, shop ? 11 : 14);
  rect(g, '#99633e', door - 8, top + 14, 16, 1.5);
  rect(g, '#e59756', door - 11, FOUNDATION - 6, 22, 2);
  rect(g, '#6f5844', door + 7, top + (shop ? 23 : 29), 2.5, 7);
  poly(g, '#cbbda0', [
    [door - 18, 134],
    [door + 18, 134],
    [door + 20, 138],
    [door - 20, 138],
  ]);
  rect(g, '#a69a80', door - 20, 138, 40, 5);
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, ink: string): void {
  const points: Point[] = [];
  for (let i = 0; i < 12; i++) points.push([x + Math.cos((i * Math.PI) / 6) * r, y + Math.sin((i * Math.PI) / 6) * r]);
  poly(g, ink, points);
}

export function chimney(shape: HouseShape): Point {
  switch (shape) {
    case 'shed':
      return [133, 25];
    case 'split':
      return [54, 12];
    case 'porch':
      return [87, 17];
    default:
      return [48, 18];
  }
}

function flowerBox(g: CanvasRenderingContext2D, x: number, y: number) {
  rect(g, '#6c4939', x - 17, y, 34, 9);
  rect(g, '#bd684b', x - 16, y + 1, 32, 6);
  rect(g, '#f79861', x - 18, y, 36, 2);
  for (let i = 0; i < 7; i++) {
    const u = x - 15 + 5 * i,
      v = y - 2 - (i % 3);
    dot(g, u, v, 4.3, i % 2 ? '#447557' : '#65944d');
    if (i % 2) {
      dot(g, u, v - 3, 3.6, i === 3 ? '#ff7763' : '#fff4d5');
      dot(g, u, v - 3, 1.4, '#f6b231');
    }
  }
}

/** The cast shadow stays under the depth-sorted facade. */
export function paintAHouseShadow(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.save();
  g.scale(w / WIDTH, h / HEIGHT);
  g.translate(99, 132);
  g.scale(1, 0.15);
  const shade = g.createRadialGradient(-5, -8, 29, 0, 0, 91);
  shade.addColorStop(0, '#3d4e386b');
  shade.addColorStop(0.71, '#3d4e383b');
  shade.addColorStop(1, '#3d4e3800');
  g.fillStyle = shade;
  g.beginPath();
  g.arc(0, 0, 91, 0, 2 * Math.PI);
  g.fill();
  g.restore();
}

export function paintARoofSnow(g: CanvasRenderingContext2D, w: number, h: number, form: HouseShape | 'shop'): void {
  g.save();
  g.scale(w / WIDTH, h / HEIGHT);
  const volumes = MASSING[form];
  for (let i = 0; i < volumes.length; i++) {
    const volume = volumes[i]!;
    if (i > 0) {
      // A lower foreground volume can cover a corner of the roof behind it.
      g.globalCompositeOperation = 'destination-out';
      paintVolume(g, volume, OCCLUSION_INK);
      g.globalCompositeOperation = 'source-over';
    }
    paintVolume(g, volume);
  }
  g.restore();
}

export function paintAHouse(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: RoofColors,
  shape: HouseShape,
  doorMix = 0.68,
): void {
  g.save();
  g.scale(w / WIDTH, h / HEIGHT);
  const [cx, cy] = chimney(shape);
  rect(g, '#b57051', cx - 6, cy, 13, 34);
  rect(g, '#83483a', cx + 3, cy, 5, 34);
  rect(g, '#ffc283', cx - 6, cy + 9, 9, 2);
  rect(g, '#8e5341', cx - 9, cy - 1, 19, 6);
  rect(g, '#d88a5c', cx - 9, cy - 1, 14, 4);
  for (const volume of MASSING[shape]) paintVolume(g, volume, colors);
  for (const x of [26, 151]) rect(g, '#71423547', x, shape === 'porch' ? 83 : 76, 3, shape === 'porch' ? 48 : 55);
  if (shape === 'gable' || shape === 'porch') {
    const mid = shape === 'gable' ? 82 : 62;
    dot(g, mid, 63, 10, '#ad7149');
    dot(g, mid, 63, 7.4, '#ffeb9d');
    rect(g, '#a26c46', mid - 7, 62, 14, 2);
    rect(g, '#a26c46', mid - 1, 56, 2, 14);
  }
  if (shape === 'shed' || shape === 'porch') {
    const [leftTop, rightTop] = shape === 'shed' ? [66, 72] : [82, 82];
    rect(g, '#e2c69c', 98, leftTop, 5, FOUNDATION - leftTop);
    rect(g, '#e2c69c', 149, rightTop, 5, FOUNDATION - rightTop);
  }
  const glassX = shape === 'split' ? 49 : 46;
  const glassY = shape === 'porch' ? 91 : 88;
  paintWindow(g, glassX, glassY, 34, 22);
  flowerBox(g, glassX + 17, glassY + 27);
  if (shape === 'split' || shape === 'gable') {
    shutter(g, glassX - 12, glassY - 3);
    shutter(g, glassX + 37, glassY - 3);
  }
  const door = doorMix * WIDTH;
  entry(g, door);
  dot(g, door + 8, 113, 2.6, '#efad49');
  dot(g, door + 7.5, 112, 1.2, '#fff9bc');
  const lx = door - 25;
  rect(g, '#654537', lx - 1, 86, 2, 7);
  rect(g, '#704b3f', lx - 4.5, 91, 9, 13);
  rect(g, '#ffdc76', lx - 3, 93, 6, 8);
  poly(g, '#45635b', [
    [lx - 6, 92],
    [lx, 86],
    [lx + 6, 92],
  ]);
  g.restore();
}

/** The wider shop keeps the same front projection and its real map entrance. */
export function paintAShop(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: RoofColors,
  doorMix: number,
): void {
  g.save();
  g.scale(w / WIDTH, h / HEIGHT);
  paintVolume(g, MASSING.shop[0], colors);
  const door = doorMix * WIDTH;
  const left = door - 23;
  const right = door + 65;
  entry(g, door, true);
  paintWindow(g, door + 23, 99, 38, 18);
  rect(g, '#ac8861', door + 27, 109, 8, 8);
  rect(g, '#b47d60', door + 38, 106, 9, 11);
  rect(g, '#948f64', door + 49, 109, 8, 8);

  rect(g, '#79462f', door - 21, 62, 42, 20);
  rect(g, '#975635', door - 20, 63, 40, 16);
  g.fillStyle = '#fff2bf';
  g.font = 'bold 12px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('상점', door, 72);

  // A broad fabric canopy reads as a shop without competing with the roof plane.
  rect(g, '#54463029', left, 93, right - left, 6);
  poly(g, '#819484', [
    [left, 93],
    [right, 93],
    [right + 4, 86],
    [left + 4, 86],
  ]);
  for (let i = 0; i < 11; i++) {
    const x = left + i * 8;
    poly(g, i % 2 ? '#ffe7b7' : '#ea7853', [
      [x, 93],
      [x + 8, 93],
      [x + 12, 83],
      [x + 4, 83],
    ]);
    const ink = i % 2 ? '#f5d89f' : '#ba5041';
    rect(g, ink, x, 93, 8, 2);
    dot(g, x + 4, 94, 4, ink);
  }
  flowerBox(g, door + 42, 124);
  g.restore();
}
