import type { Home, Point, Rect, Room, VillageMap } from './map';

// Recipe v1 starts from these original vertices; their order determines the seed's random draws.
export const BASE_SHORE: readonly Point[] = [
  [-665, -428],
  [-245, -458],
  [96, -422],
  [400, -465],
  [730, -428],
  [1090, -398],
  [1425, -249],
  [1600, -80],
  [1645, 190],
  [1607, 424],
  [1638, 714],
  [1569, 1030],
  [1402, 1268],
  [1134, 1344],
  [792, 1394],
  [488, 1326],
  [169, 1388],
  [-156, 1340],
  [-482, 1390],
  [-848, 1304],
  [-1104, 1144],
  [-1186, 872],
  [-1164, 655],
  [-1196, 425],
  [-1208, 126],
  [-1084, -141],
  [-897, -321],
].map(([x, y]) => ({ x: x!, y: y! }));

export function extendWest(shore: readonly Point[]): Point[] {
  // Insert the coast extension outside the original editable grid. Keep the original adjoining vertices.
  return [
    ...shore.slice(0, 21),
    { x: -1300, y: 1075 },
    { x: -1600, y: 1045 },
    { x: -1727, y: 982 },
    { x: -1760, y: 888 },
    { x: -1739, y: 773 },
    { x: -1651, y: 674 },
    { x: -1642, y: 545 },
    { x: -1730, y: 407 },
    { x: -1738, y: 286 },
    { x: -1669, y: 167 },
    { x: -1500, y: 102 },
    ...shore.slice(26),
  ];
}

export const SHORE = extendWest(BASE_SHORE);

export const POND = { x: -387, y: -265, rx: 130, ry: 61 } as const;

export const HOME_SIZE = { w: 187, h: 151 } as const;
export function houseBox(door: Point): Rect {
  return { x: Math.round(door.x - HOME_SIZE.w * 0.68), y: door.y - HOME_SIZE.h - 2, ...HOME_SIZE };
}

export function houseFootprint(door: Point): Rect {
  const box = houseBox(door);
  return { x: box.x + 18, y: door.y - 61, w: box.w - 36, h: 49 };
}

export function onIsland(x: number, y: number, shore: readonly Point[] = SHORE): boolean {
  let land = false;
  for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) {
    const a = shore[i]!;
    const b = shore[j]!;
    if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) land = !land;
  }
  return land;
}

// New lots sit west of the old editable grid so existing gardens never have to move.
const WESTERN_LOTS: readonly Point[] = [
  { x: -1350, y: 350 },
  { x: -1350, y: 677 },
];

function westernLot(door: Point, slot: number): { home: Home; room: Room } {
  const { x, y, w } = houseBox(door);
  const cx = x + w / 2;
  const cy = door.y - 96;
  const roof = [
    { x, y: y + 72 },
    { x: x + 46, y: y + 28 },
    { x: x + 148, y: y + 22 },
    { x: x + 181, y: y + 65 },
    { x: x + 79, y: y + 74 },
  ];
  return {
    home: { slot, door, roof, decor: { x: door.x + 53, y: door.y }, tag: { x: cx, y } },
    room: { slot, cx, cy, rect: { x: cx - 107, y: cy - 114, w: 214, h: 228 }, wall: roof },
  };
}

/** Extend the original valley without renumbering occupied cells or moving doors. */
export function surroundVillage(map: VillageMap): VillageMap {
  const river: Point[] = [];
  const append = (pairs: number[][]): void => {
    for (const [x, y] of pairs) river.push({ x: x!, y: y! });
  };
  append([
    [995, -504],
    [894, -294],
    [958, -134],
  ]);
  for (const p of map.river) {
    if (p.x === 977 && p.y === 941)
      append([
        [752, 1063],
        [821, 1234],
        [796, 1476],
        [985, 1476],
        [1018, 1234],
        [939, 1063],
      ]);
    river.push(p);
  }
  append([
    [1135, -134],
    [1084, -294],
    [1170, -504],
  ]);
  const { fount: _removedFountain, ...places } = map.places;
  const x = -1890;
  const lots = WESTERN_LOTS.map((door, i) => westernLot(door, map.homes.length + i));
  return {
    ...map,
    height: 1980,
    bounds: { x, y: -504, w: map.bounds.x + map.bounds.w - x, h: 1980 },
    homes: [...map.homes, ...lots.map(({ home }) => home)],
    rooms: [...map.rooms, ...lots.map(({ room }) => room)],
    river,
    places: {
      ...places,
      west: { x: -1545, y: 920, label: '서쪽 모래톱' },
      north: { x: 410, y: -290, label: '북쪽 숲' },
      pond: { x: -300, y: -191, label: '숲 연못' },
      south: { x: 510, y: 1190, label: '남쪽 해안' },
    },
    roots: [
      ...map.roots,
      { x: 228, y: -224, r: 27 },
      { x: 585, y: -298, r: 31 },
      { x: -565, y: -237, r: 31 },
      { x: -606, y: -169, r: 28 },
      { x: -265, y: -345, r: 29 },
      { x: -206, y: -312, r: 31 },
      { x: 321, y: -378, r: 27 },
      { x: 481, y: -364, r: 28 },
      { x: 253, y: 1172, r: 29 },
      { x: -180, y: 1112, r: 27 },
      { x: -720, y: 1019, r: 27 },
      { x: 1240, y: 1066, r: 25 },
    ],
  };
}
