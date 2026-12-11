// Recipe v3. The coordinates of homes, the shop and the existing bridge site
// are invariants; only new world's coast, channel and ponds use this generator.
import { CELL_H, CELL_W, COLS, NORTH_ROWS, SOUTH_ROWS, WEST_COLS, X0 } from './grid';
import { type GridTerrain, gridShape } from './grid-terrain';
import { HARBOR, onIsland } from './island';
import type { Point } from './map';
import { seededRandom } from './map-recipe';
import { type Shrub, scenery } from './scenery';
import type { Terrain } from './terrain';
import { villageMap } from './village';

const rowAt = (y: number) => Math.floor(y / CELL_H);
const colAt = (x: number) => Math.floor((x - X0) / CELL_W);
const center = (col: number, row: number): Point => ({ x: X0 + (col + 0.5) * CELL_W, y: (row + 0.5) * CELL_H });
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const cap = (t: number) => Math.max(0, Math.min(1, t));
const ellipse = (p: Point, cx: number, cy: number, rx: number, ry: number) =>
  ((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 < 1;
const bump = (x: number, mid: number, radius: number) => smooth(cap(1 - Math.abs(x - mid) / radius));
type Pond = Terrain['pond'];
type Knot = readonly [y: number, x: number, width: number];

/** Coherent capes and bays, not independent noise on every bank tile. */
function shoreFor(rand: () => number, style: number): Point[] {
  const jitter = (n: number) => (rand() - 0.5) * 2 * n;
  const cape = style === 0 ? -1 : style === 1 ? 0 : 1;
  return [
    [-1035, -192],
    [-690, -361 + jitter(34)],
    [-298, -419 + jitter(43)],
    [78, -401 + jitter(26)],
    [425, -407 + 52 * cape + jitter(24)],
    [772, -424 + jitter(30)],
    [1130, -397 + jitter(29)],
    [1420, -268 + jitter(46)],
    [1595, -75 + jitter(27)],
    [1624, 181 + jitter(40)],
    [1556 + jitter(21), 362 + jitter(43)],
    [1632 - 16 * cape, 555 + jitter(38)],
    [1627, 820 + jitter(42)],
    [1592, 998 + jitter(30)],
    [1432 + jitter(41), 1170 + 35 * cape + jitter(38)],
    [1193 + jitter(55), 1310 + jitter(58)],
    [867 + jitter(55), 1329 + jitter(64)],
    [530 + jitter(50), 1330 - 103 * cape + jitter(45)],
    [166 + jitter(54), 1372 - 72 * cape + jitter(42)],
    [-180 + jitter(58), 1284 + 96 * cape + jitter(34)],
    [-532 + jitter(57), 1307 + 89 * cape + jitter(35)],
    [-868, 1224 + jitter(74)],
    [-1125, 1155 + jitter(60)],
    [-1438, 1075 + jitter(40)],
    [-1697, 1007 + jitter(19)],
    [-1770, 937],
    [-1774, 812],
    [-1684 + jitter(25), 742],
    [-1638 - 63 * cape + jitter(25), 592],
    [-1589 - 41 * cape + jitter(24), 454],
    [-1697 + jitter(37), 310],
    [-1625 + jitter(43), 183],
    [-1458 + jitter(40), 106],
    [-1247 + jitter(78), -55],
  ].map(([x, y]) => ({ x: x!, y: y! }));
}

function channelFor(rand: () => number, style: number): readonly Knot[] {
  const r = (min: number, max: number) => mix(min, max, rand());
  const [mouthX, bendX] = [
    [r(640, 825), r(656, 825)],
    [r(910, 1170), r(920, 1100)],
    [r(1605, 1700), r(1220, 1450)],
  ][style]!;
  return [
    [-560, r(585, 1160), r(4.5, 5.9)],
    [-295, r(610, 1030), r(3.4, 5.0)],
    [-55, r(665, 1000), r(3.1, 4.8)],
    [170, r(812, 965), r(3.3, 5.6)],
    [380, 946, 4],
    [646, 946, 4],
    [802, r(823, 995), r(3.35, 4.8)],
    [978, style === 2 ? r(865, 970) : r(665, 970), r(3.3, 5.2)],
    [1215, bendX!, r(3.5, 5.3)],
    [1494, mouthX!, r(4.4, 6)],
  ];
}

export function createVariedIsland(seed: string): Terrain {
  const geo = seededRandom(seed, 'varied-geography-v3');
  const style = Math.floor(geo() * 3);
  const shore = shoreFor(geo, style);
  const land = gridShape((x, y) => onIsland(x, y, shore));
  const knots = channelFor(geo, style);
  const rows = new Map<number, { left: number; right: number }>();
  let i = 1;
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    const { y } = center(0, row);
    while (y > knots[i]![0]) i++;
    const [y0, x0, w0] = knots[i - 1]!;
    const [y1, x1, w1] = knots[i]!;
    const t = smooth((y - y0) / (y1 - y0));
    const width = Math.round(mix(w0, w1, t));
    const left = Math.round((mix(x0, x1, t) - X0) / CELL_W - width / 2);
    rows.set(row, { left, right: left + width });
  }
  const river = gridShape((x, y) => {
    const { left, right } = rows.get(rowAt(y))!;
    return colAt(x) >= left && colAt(x) < right;
  });

  // Offset two overlapping lobes to make the main pond asymmetrical. On some
  // layouts a small completely separate reed pool sits in the far meadow.
  const px = style === 0 ? mix(-850, -630, geo()) : style === 1 ? mix(-540, -314, geo()) : mix(-243, -45, geo());
  const py = mix(-274, -196, geo());
  const pond: Pond = { x: px, y: py, rx: mix(116, 152, geo()), ry: mix(57, 86, geo()) };
  const px2 = style === 2 ? mix(-850, -600, geo()) : mix(-240, 70, geo());
  const py2 = style === 0 ? mix(893, 994, geo()) : mix(978, 1090, geo());
  const hasPool = geo() < (style === 0 ? 0.75 : 0.43);
  const ponds = gridShape((x, y) => {
    const p = { x, y };
    return (
      land.contains(x, y) &&
      (ellipse(p, px, py, pond.rx, pond.ry) ||
        ellipse(p, px + 78, py + 28, pond.rx * 0.65, pond.ry * 0.86) ||
        (hasPool && ellipse(p, px2, py2, 104, 62)))
    );
  });

  const north = new Map<number, number>();
  const south = new Map<number, number>();
  const west = new Map<number, number>();
  const east = new Map<number, number>();
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    for (let col = -WEST_COLS; col < COLS; col++) {
      const { x, y } = center(col, row);
      if (!land.contains(x, y)) continue;
      if (!north.has(col)) north.set(col, row);
      if (!west.has(row)) west.set(row, col);
      south.set(col, row);
      east.set(row, col);
    }
  }
  // Wide, smooth sand at coves, sparse inlets elsewhere; no artificial strip
  // around inland ponds or the river.
  const southCove = [-540, 220, 667][style]! + mix(-120, 120, geo());
  const southSpan = mix(730, 1090, geo());
  const eastCove = mix(535, 970, geo());
  const northCove = mix(-700, 800, geo());
  const beach = gridShape((x, y) => {
    if (!land.contains(x, y) || ponds.contains(x, y) || river.contains(x, y)) return false;
    const r = rowAt(y);
    const c = colAt(x);
    const sd = Math.round(2 + (style === 2 ? 4.5 : 7.2) * bump(x, southCove, southSpan));
    const wd = Math.round(0.7 + 3.7 * bump(y, HARBOR.y, 345) + (style === 0 ? 2.4 * bump(y, 356, 400) : 0));
    const ed = Math.round(0.8 + (style === 2 ? 4.3 : 2.4) * bump(y, eastCove, 370));
    const nd = Math.round(0.45 + 1.9 * bump(x, northCove, 580));
    return r > south.get(c)! - sd || r < north.get(c)! + nd || c < west.get(r)! + wd || c > east.get(r)! - ed;
  });
  const grid: GridTerrain = { land, garden: land, beach, river, pond: ponds };
  const dry = (x: number, y: number) => land.contains(x, y) && !river.contains(x, y) && !ponds.contains(x, y);

  const southPoint = { x: [-446, 348, 586][style]!, y: 1190 };
  let best: Point | undefined;
  let d2 = Infinity;
  for (let row = 27; row < SOUTH_ROWS; row++) {
    for (let col = 1; col < COLS; col++) {
      const p = center(col, row);
      const score = (p.x - southPoint.x) ** 2 + (p.y - southPoint.y) ** 2;
      if (score >= d2 || !beach.contains(p.x, p.y) || !dry(p.x, p.y)) continue;
      best = p;
      d2 = score;
    }
  }
  const places = {
    ...villageMap.places,
    north: { x: 208 + 180 * geo(), y: -302 + 50 * geo(), label: '북쪽 숲' },
    pond: { x: px, y: py + pond.ry + 42, label: '숲 연못' },
    south: { ...(best ?? southPoint), label: '남쪽 해안' },
  };
  const keep = [
    HARBOR,
    { x: 786, y: 514 },
    { x: 1080, y: 514 },
    ...Object.values(places),
    ...villageMap.homes.flatMap(({ door, decor }) => [door, decor]),
  ];
  const roots: Array<Terrain['roots'][number]> = [];
  const shrubs: Shrub[] = [];
  const room = (x: number, y: number, candidates: readonly Point[], gap: number) =>
    candidates.every((q) => Math.hypot(x - q.x, y - q.y) > gap);
  const clear = (x: number, y: number, size: number) =>
    room(x, y, keep, 73) &&
    room(x, y, roots, 79) &&
    room(x, y, shrubs, 67) &&
    [-size, 0, size].every((dx) => [-size, 0, size].every((dy) => dry(x + dx, y + dy)));

  // Existing orchard/meadow scenery helps players orient around the village;
  // sparse, seeded groves around landmarks let the terrain itself stand out.
  for (const root of villageMap.roots)
    if (clear(root.x, root.y, root.r + 5) && !beach.contains(root.x, root.y)) roots.push(root);
  for (const shrub of scenery) if (clear(shrub.x, shrub.y, Math.round(shrub.rx * 0.6))) shrubs.push(shrub);
  const plants = seededRandom(seed, 'varied-flora-v3');
  for (const [cx, cy, rx, ry, count] of [
    [px, py, 245, 134, 11],
    [places.north.x, places.north.y, 370, 112, 12],
    [-774, 660, 435, 375, 21],
    [1188, 800, 270, 385, 11],
    [0, 1090, 568, 241, 16],
  ] as const) {
    let placed = 0;
    for (let n = 0; n < count * 28 && placed < count; n++) {
      const x = Math.round(cx + mix(-rx, rx, plants()));
      const y = Math.round(cy + mix(-ry, ry, plants()));
      if (!clear(x, y, 26) || beach.contains(x, y)) continue;
      if (placed++ % 4 === 2) shrubs.push({ name: `v3-grove-${shrubs.length}`, x, y, rx: 40, ry: 17 });
      else roots.push({ x, y, r: Math.round(mix(20, 27, plants())) });
    }
  }
  const sandCandidates: Point[] = [];
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) {
    for (let col = -WEST_COLS; col < COLS; col++) {
      const p = center(col, row);
      if (beach.contains(p.x, p.y) && clear(p.x, p.y, 19)) sandCandidates.push(p);
    }
  }
  for (let n = 0; n < 150 && n < sandCandidates.length; n++) {
    const p = sandCandidates[Math.floor(plants() * sandCandidates.length)]!;
    if (
      !clear(p.x, p.y, 19) ||
      !room(
        p.x,
        p.y,
        roots.filter((root) => root.kind === 'palm'),
        152,
      )
    )
      continue;
    roots.push({ ...p, r: 15, kind: 'palm' });
    if (roots.filter((root) => root.kind === 'palm').length >= 11) break;
  }
  return {
    grid,
    shore: land.rings[0]!,
    gardenShore: land.rings[0]!,
    river: river.rings[0]!,
    pond,
    roots,
    shrubs,
    places,
  };
}
