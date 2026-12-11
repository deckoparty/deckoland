import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';

export const OUTDOOR_GROUPS = [
  ['routes', '길과 언덕'],
  ['plaza', '마을 광장'],
  ['play', '놀이터'],
  ['shore', '물가 쉼터'],
  ['garden', '정원과 살림'],
  ['camp', '피크닉과 야영'],
] as const;

export type OutdoorGroup = (typeof OUTDOOR_GROUPS)[number][0];
export type OutdoorRotation = 0 | 1 | 2 | 3;
type Use = 'decor' | 'seat' | 'light' | 'stairs' | 'shore';

type Entry = readonly [string, OutdoorGroup, string, number, number, number, 'clear' | 'solid', Use];

const entries = [
  ['wood-stairs', 'routes', '나무 계단', 110, 1, 1, 'clear', 'stairs'],
  ['stone-stairs', 'routes', '돌계단', 170, 1, 1, 'clear', 'stairs'],
  ['ramp', 'routes', '완만한 경사로', 150, 1, 1, 'clear', 'stairs'],
  ['cliff-rail', 'routes', '절벽 난간', 32, 2, 1, 'solid', 'decor'],
  ['streetlamp', 'routes', '가로등', 56, 1, 1, 'solid', 'light'],
  ['trail-marker', 'routes', '길 안내 팻말', 22, 1, 1, 'solid', 'decor'],
  ['drink-vending', 'plaza', '음료 자판기', 85, 1, 1, 'solid', 'decor'],
  ['snack-cart', 'plaza', '간식 수레', 105, 2, 1, 'solid', 'decor'],
  ['notice-board', 'plaza', '마을 게시판', 52, 2, 1, 'solid', 'decor'],
  ['fountain', 'plaza', '분수', 175, 2, 2, 'solid', 'decor'],
  ['outdoor-table', 'plaza', '야외 탁자', 55, 2, 1, 'solid', 'decor'],
  ['flower-display', 'plaza', '꽃 진열대', 38, 2, 1, 'solid', 'decor'],
  ['slide', 'play', '미끄럼틀', 75, 2, 2, 'solid', 'decor'],
  ['swing', 'play', '그네', 82, 2, 1, 'solid', 'seat'],
  ['seesaw', 'play', '시소', 62, 2, 1, 'solid', 'seat'],
  ['sandbox', 'play', '모래 놀이터', 49, 2, 2, 'clear', 'decor'],
  ['spring-rider', 'play', '스프링 흔들말', 44, 1, 1, 'solid', 'seat'],
  ['fishing-platform', 'shore', '낚시 발판', 64, 2, 1, 'clear', 'shore'],
  ['parasol', 'shore', '파라솔', 40, 1, 1, 'solid', 'decor'],
  ['hammock', 'shore', '해먹', 58, 2, 1, 'solid', 'seat'],
  ['fish-crate', 'shore', '물고기 상자', 23, 1, 1, 'solid', 'decor'],
  ['gear-rack', 'shore', '낚시 도구 선반', 39, 2, 1, 'solid', 'decor'],
  ['buoy-decor', 'shore', '부표 장식', 24, 1, 1, 'solid', 'decor'],
  ['planter-box', 'garden', '나무 화분 상자', 29, 2, 1, 'solid', 'decor'],
  ['vine-arch', 'garden', '덩굴 아치', 61, 2, 1, 'clear', 'decor'],
  ['clothesline', 'garden', '빨랫줄', 34, 2, 1, 'clear', 'decor'],
  ['rain-barrel', 'garden', '빗물통', 31, 1, 1, 'solid', 'decor'],
  ['bird-feeder', 'garden', '새 모이통', 27, 1, 1, 'solid', 'decor'],
  ['folding-chair', 'camp', '접이식 의자', 26, 1, 1, 'solid', 'seat'],
  ['picnic-basket', 'camp', '피크닉 바구니', 19, 1, 1, 'clear', 'decor'],
  ['grill', 'camp', '야외 그릴', 59, 1, 1, 'solid', 'decor'],
  ['lantern', 'camp', '캠핑 랜턴', 25, 1, 1, 'clear', 'light'],
  ['small-campfire', 'camp', '작은 모닥불', 46, 1, 1, 'solid', 'light'],
] as const satisfies readonly Entry[];

export type OutdoorId = (typeof entries)[number][0];
/** These IDs use a distinct wire/UI namespace, including the legacy collision: lantern. */
export type OutdoorItemKey = `outdoor:${OutdoorId}`;

export interface OutdoorSpec {
  readonly id: OutdoorId;
  readonly group: OutdoorGroup;
  readonly name: string;
  readonly price: number;
  readonly width: number;
  readonly depth: number;
  readonly blocking: boolean;
  readonly use: Use;
}

export const OUTDOOR_CATALOG: readonly OutdoorSpec[] = entries.map(
  ([id, group, name, price, width, depth, blocking, use]) => ({
    id,
    group,
    name,
    price,
    width,
    depth,
    blocking: blocking === 'solid',
    use,
  }),
);
export const OUTDOOR_IDS: readonly OutdoorId[] = OUTDOOR_CATALOG.map(({ id }) => id);
const specs = new Map<string, OutdoorSpec>(OUTDOOR_CATALOG.map((spec) => [spec.id, spec]));

export const outdoorSpec = (id: unknown): OutdoorSpec | undefined =>
  typeof id === 'string' ? specs.get(id) : undefined;
export const outdoorKey = (id: OutdoorId): OutdoorItemKey => `outdoor:${id}`;
export const outdoorFromKey = (key: string): OutdoorId | undefined =>
  key.startsWith('outdoor:') ? outdoorSpec(key.slice(8))?.id : undefined;

export const OUTDOOR_STACK_LIMIT = 99;
export type OutdoorStock = Partial<Record<OutdoorId, number>>;

/** Sparse saves: legacy/missing data remains empty, and unknown IDs never become inventory. */
export function loadOutdoorStock(value: unknown): OutdoorStock {
  const result: OutdoorStock = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const id of OUTDOOR_IDS) {
    const count: unknown = Object.getOwnPropertyDescriptor(value, id)?.value;
    if (typeof count === 'number' && Number.isInteger(count) && count > 0 && count <= OUTDOOR_STACK_LIMIT)
      result[id] = count;
  }
  return result;
}

/** Return an updated stack, or undefined for exhausted inventory/full capacity. */
export function changeOutdoorStock(
  stock: Readonly<OutdoorStock>,
  id: OutdoorId,
  delta: 1 | -1,
): OutdoorStock | undefined {
  const count = (stock[id] ?? 0) + delta;
  if (count < 0 || count > OUTDOOR_STACK_LIMIT) return;
  const next = { ...stock };
  if (count) next[id] = count;
  else delete next[id];
  return next;
}

function validCell(id: number): boolean {
  return Number.isSafeInteger(id) && id >= 0 && cellAt(cellCenter(id)) === id;
}

export function isOutdoorRotation(value: unknown): value is OutdoorRotation {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

/** The anchor is the northwest occupied cell. Odd quarter turns swap width and depth. */
export function outdoorFootprint(spec: OutdoorSpec, anchor: number, rotation: OutdoorRotation): number[] | undefined {
  if (!validCell(anchor) || !isOutdoorRotation(rotation)) return;
  const width = rotation % 2 ? spec.depth : spec.width;
  const depth = rotation % 2 ? spec.width : spec.depth;
  const { x, y } = cellCenter(anchor);
  const ids: number[] = [];
  for (let row = 0; row < depth; row++) {
    for (let col = 0; col < width; col++) {
      const cell = cellAt({ x: x + col * CELL_W, y: y + row * CELL_H });
      if (cell < 0) return;
      ids.push(cell);
    }
  }
  return ids;
}

/** A connector's anchor is its low landing; 0 faces north and rotation advances clockwise. */
export function outdoorConnectorTarget(anchor: number, rotation: OutdoorRotation): number | undefined {
  if (!validCell(anchor) || !isOutdoorRotation(rotation)) return;
  const { x, y } = cellCenter(anchor);
  const next = cellAt({
    x: x + (rotation === 1 ? CELL_W : rotation === 3 ? -CELL_W : 0),
    y: y + (rotation === 2 ? CELL_H : rotation === 0 ? -CELL_H : 0),
  });
  return next < 0 ? undefined : next;
}

export interface OutdoorPlacement {
  readonly id: OutdoorId;
  readonly anchor: number;
  readonly rotation: OutdoorRotation;
  readonly ownerId: string;
}

/** Mount/seat/circuit behavior belongs to the authoritative game, not the item or client packet. */
export function outdoorPlacementCells(placement: OutdoorPlacement): number[] | undefined {
  const spec = outdoorSpec(placement.id);
  if (!spec) return;
  if (spec.use !== 'stairs') return outdoorFootprint(spec, placement.anchor, placement.rotation);
  const high = outdoorConnectorTarget(placement.anchor, placement.rotation);
  return high === undefined ? undefined : [placement.anchor, high];
}

export type OutdoorPlacementIssue = 'outside' | 'occupied' | 'blocked' | 'not-a-connector' | 'not-near-water';

export interface OutdoorPlacementRules {
  /** Excludes homes, bridges, crops, trees, paths as applicable, and active residents. */
  readonly occupied: (cell: number) => boolean;
  readonly editable: (cell: number) => boolean;
  /** Checks the actual map tiers, walkable landings and edge uniqueness. */
  readonly connector?: (low: number, high: number) => boolean;
  readonly nearWater?: (cell: number) => boolean;
}

/** Both previews and server placement may use this; only server/solo authority commits it. */
export function outdoorPlacementIssue(
  placement: OutdoorPlacement,
  rules: OutdoorPlacementRules,
): OutdoorPlacementIssue | undefined {
  const spec = outdoorSpec(placement.id);
  const cells = outdoorPlacementCells(placement);
  if (!spec || !cells) return 'outside';
  if (cells.some((cell) => !rules.editable(cell))) return 'blocked';
  if (cells.some(rules.occupied)) return 'occupied';
  if (spec.use === 'stairs' && !rules.connector?.(cells[0]!, cells[1]!)) return 'not-a-connector';
  if (spec.use === 'shore' && !cells.some((cell) => rules.nearWater?.(cell) === true)) return 'not-near-water';
}

/** Purchases use actor-controlled inventory and the catalog price; no implicit grants. */
export function purchaseOutdoor(coins: number, stock: Readonly<OutdoorStock>, id: string) {
  const spec = outdoorSpec(id);
  if (!spec || !Number.isSafeInteger(coins) || coins < spec.price) return;
  const next = changeOutdoorStock(stock, spec.id, 1);
  if (next) return { coins: coins - spec.price, stock: next };
}

/** Picking up never transfers another resident's property or destroys a full-stack item. */
export function reclaimOutdoor(stock: Readonly<OutdoorStock>, placement: OutdoorPlacement, actorId: string) {
  if (placement.ownerId !== actorId) return;
  return changeOutdoorStock(stock, placement.id, 1);
}
