// The village's editable ground. Cell IDs are stable in saves and on the wire; do not re-grid them.
import { z } from 'zod';
import { GROW_MS } from './content';
import {
  FURNITURE,
  FURNITURE_SPEC,
  type Furniture,
  isFurniture,
  lifting,
  needsPlacementSpace,
  placing,
} from './furniture';
import { inRect } from './map';
import { type MapRecipe, seededRandom } from './map-recipe';
import { type Point, villageMap } from './village';
import { legacyWalkable, type Walkable } from './walkable';

export const CELL_W = 44;
export const CELL_H = 36;
export const REACH = 70;
const COLS = 67;
const SOUTH_ROWS = 41;
const NORTH_ROWS = 14;
// Existing nonnegative cell IDs still refer to exactly the same world coordinates.
const NORTH_ID_ROW = 64;
const X0 = -1254;
const WEST_COLS = 13;
const WEST_X = X0 - WEST_COLS * CELL_W;
const WEST_ID = 6000;
const CLEARED = -1;
const PATH = -2;
const TILLED = -3;
export const FRUIT_GROW_MS = 45_000;

export const TREE_GROW_MS = 25_000;
const objectSchema = z.object({
  kind: z.enum(['apple', 'orange', ...FURNITURE]),
  made: z.number(),
  picked: z.number(),
});
export type GridObject = z.infer<typeof objectSchema>;
export const groundSchema = z.object({
  // Negative values are permanent land edits; positive values are seed timestamps.
  cells: z.record(z.string().regex(/^\d{1,4}$/), z.number().min(TILLED)),
  objects: z.record(z.string().regex(/^\d{1,4}$/), objectSchema.nullable()).default({}),
});
export type GroundState = z.infer<typeof groundSchema>;
export const TOOLS = [
  'hand',
  'hoe',
  'path',
  'tree',
  'bench',
  'mat',
  'rod',
  'flowers',
  'fence',
  'lantern',
  'mailbox',
] as const;
export type Tool = (typeof TOOLS)[number];
export type GroundKind = 'grass' | 'weed' | 'path' | 'soil' | 'seed' | 'ready';
export type GroundOp =
  | 'weed'
  | 'lay'
  | 'lift'
  | 'till'
  | 'level'
  | 'sow'
  | 'reap'
  | 'fruit'
  | 'plant-tree'
  | 'pull-tree'
  | `place-${Furniture}`
  | `lift-${Furniture}`
  | 'rest'
  | 'check-mail';
export interface LandAction {
  op: GroundOp;
  index: number;
  label: string;
}

export const emptyGround = (): GroundState => ({ cells: {}, objects: {} });

export function cellAt({ x, y }: Point): number {
  const col = Math.floor((x - X0) / CELL_W);
  const row = Math.floor(y / CELL_H);
  if (col < -WEST_COLS || col >= COLS || row < -NORTH_ROWS || row >= SOUTH_ROWS) return -1;
  if (col < 0) return WEST_ID + (row + NORTH_ROWS) * WEST_COLS + WEST_COLS + col;
  return (row < 0 ? NORTH_ID_ROW - row - 1 : row) * COLS + col;
}

export function cellCenter(index: number): Point {
  if (index >= WEST_ID) {
    const offset = index - WEST_ID;
    return {
      x: WEST_X + ((offset % WEST_COLS) + 0.5) * CELL_W,
      y: (Math.floor(offset / WEST_COLS) - NORTH_ROWS + 0.5) * CELL_H,
    };
  }
  const encoded = Math.floor(index / COLS);
  const row = encoded >= NORTH_ID_ROW ? NORTH_ID_ROW - encoded - 1 : encoded;
  return { x: X0 + ((index % COLS) + 0.5) * CELL_W, y: (row + 0.5) * CELL_H };
}

// Keep the bridge and its approaches clear; other public meadows can be tended.
const BRIDGE_RESERVE = { x: 796, y: 453, w: 274, h: 129 };

export function treeObject(obj: GridObject): boolean {
  return obj.kind === 'apple' || obj.kind === 'orange';
}

export function treeMature(obj: GridObject, now: number): boolean {
  return !obj.made || now - obj.made >= TREE_GROW_MS;
}

function legacyTrees(): Map<number, GridObject> {
  return new Map(
    (
      [
        [484, 90, 'apple'],
        [264, 234, 'orange'],
        [132, 342, 'orange'],
        [616, 90, 'apple'],
        [-1012, 162, 'orange'],
        [-528, 162, 'apple'],
        [-716, 702, 'apple'],
        [704, 702, 'orange'],
        [264, 666, 'apple'],
        [-484, 594, 'orange'],
      ] as const
    ).map(([x, y, kind]) => [cellAt({ x, y }), { kind, made: 0, picked: 0 }]),
  );
}

export type Garden = ReturnType<typeof createGarden>;

export function createGarden({ brushesShrub, clear, gardenClear }: Walkable, recipe?: MapRecipe) {
  function workable(p: Point, west: boolean): boolean {
    if (inRect(BRIDGE_RESERVE, p.x, p.y)) return false;
    if (
      villageMap.homes.some(
        ({ door, decor }) =>
          Math.hypot(p.x - door.x, p.y - door.y) < 52 || Math.hypot(p.x - decor.x, p.y - decor.y) < 36,
      )
    )
      return false;
    // The coast is an additive build area; v1 keeps its original cell and vegetation masks.
    return !brushesShrub(p.x, p.y) && (west ? clear(p.x, p.y) : gardenClear(p.x, p.y));
  }

  const editable = new Set<number>();
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++) for (let col = 0; col < COLS; col++) addCell(row, col, false);
  const starterCells = [...editable];
  for (let row = -NORTH_ROWS; row < SOUTH_ROWS; row++)
    for (let col = -WEST_COLS; col < 4; col++) addCell(row, col, true);

  function addCell(row: number, col: number, west: boolean): void {
    const i = cellAt({ x: X0 + (col + 0.5) * CELL_W, y: (row + 0.5) * CELL_H });
    const { x, y } = cellCenter(i);
    if (
      workable({ x, y }, west) &&
      [-1, 1].every((a) => [-1, 1].every((b) => workable({ x: x + a * 20, y: y + b * 15 }, west)))
    )
      editable.add(i);
  }

  function editableCell(index: number): boolean {
    return editable.has(index);
  }

  // Natural starters are individual grid objects, with their own harvest clock and removal record.
  function wildTrees(seed: string): Map<number, GridObject> {
    const rng = seededRandom(seed, 'fruit-v1');
    const trees = new Map<number, GridObject>();
    const { west: _coast, ...originalPlaces } = villageMap.places;
    const reserved = [...Object.values(originalPlaces), ...villageMap.homes.map(({ door }) => door)];
    for (const [x, y, w, h, count] of [
      [-1010, 105, 690, 675, 4], // Orchard
      [140, 55, 570, 270, 3], // Near the village
      [195, 640, 475, 285, 3], // Southern meadow
    ] as const) {
      const cells = starterCells.filter((i) => {
        const p = cellCenter(i);
        return inRect({ x, y, w, h }, p.x, p.y) && reserved.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 100);
      });
      for (let n = 0; n < count && cells.length; n++) {
        const i = cells.splice(Math.floor(rng() * cells.length), 1)[0]!;
        const p = cellCenter(i);
        for (let j = cells.length - 1; j >= 0; j--) {
          const q = cellCenter(cells[j]!);
          if (Math.hypot(p.x - q.x, p.y - q.y) < 110) cells.splice(j, 1);
        }
        trees.set(i, { kind: n % 2 ? 'orange' : 'apple', made: 0, picked: 0 });
      }
    }
    return trees;
  }
  const WILD_TREES = recipe ? wildTrees(recipe.seed) : legacyTrees();

  function objectAt(state: GroundState, index: number): GridObject | null {
    return Object.hasOwn(state.objects, index) ? (state.objects[index] ?? null) : (WILD_TREES.get(index) ?? null);
  }

  function* gridObjects(state: GroundState): Iterable<[number, GridObject]> {
    for (const i of new Set([...WILD_TREES.keys(), ...Object.keys(state.objects).map(Number)])) {
      const obj = objectAt(state, i);
      if (obj) yield [i, obj];
    }
  }

  function hitObject(state: GroundState, point: Point, now: number): number {
    let hit = -1;
    let front = -Infinity;
    for (const [index, obj] of gridObjects(state)) {
      const p = cellCenter(index);
      const tree = treeObject(obj) && treeMature(obj, now);
      const w = tree ? 45 : 22;
      const top = tree ? 90 : isFurniture(obj.kind) ? FURNITURE_SPEC[obj.kind].top : 30;
      if (p.y > front && Math.abs(p.x - point.x) < w && point.y >= p.y - top && point.y <= p.y + 17) {
        hit = index;
        front = p.y;
      }
    }
    return hit;
  }

  function blockedByObject(state: GroundState, x: number, y: number): boolean {
    const center = cellAt({ x, y });
    if (center < 0) return false;
    for (const i of [center, ...adjoining(center)]) {
      const obj = objectAt(state, i);
      if (!obj) continue;
      const foot = isFurniture(obj.kind) ? FURNITURE_SPEC[obj.kind].foot : ([20, 15] as const);
      if (!foot) continue;
      const p = cellCenter(i);
      const [rx, ry] = foot;
      if (((x - p.x) / rx) ** 2 + ((y - p.y) / ry) ** 2 < 1) return true;
    }
    return false;
  }

  const weedRandom = recipe ? seededRandom(recipe.seed, 'weeds-v1') : null;
  const WEEDS = starterCells.filter((index) => {
    const { x, y } = cellCenter(index);
    // Stable, sparse tufts in open meadows. The first few are visible from the starting path.
    const nearHome = (x === 440 && y === 522) || (x === 572 && y === 450);
    const inOldMeadow = x > 338 && x < 625 && y > 580 && y < 812;
    const scatter = weedRandom ? weedRandom() * 127 : (index * 97 + Math.floor(index / COLS) * 37) % 127;
    return !WILD_TREES.has(index) && (nearHome || (y > 170 && scatter < (inOldMeadow ? 8 : 3)));
  });
  const weeds = new Set(WEEDS);

  /** Old saves parked their crops in six fenced beds. Keep each seed's original planting time. */
  function expandLegacyBeds(plots: unknown): GroundState {
    const ground = emptyGround();
    if (!Array.isArray(plots)) return ground;
    for (const [i, { x, y, w, h }] of villageMap.plots.entries()) {
      const stamp: unknown = plots[i];
      const cell = cellAt({ x: x + w / 2, y: y + h / 2 });
      if (editableCell(cell) && typeof stamp === 'number' && Number.isFinite(stamp) && stamp > 0)
        ground.cells[cell] = stamp;
    }
    return ground;
  }

  function groundKind(state: GroundState, index: number, now: number): GroundKind {
    const stamp = state.cells[index];
    if (stamp === PATH) return 'path';
    if (stamp === TILLED) return 'soil';
    if (stamp && stamp > 0) return now - stamp >= GROW_MS ? 'ready' : 'seed';
    return stamp !== CLEARED && weeds.has(index) ? 'weed' : 'grass';
  }

  function fruitReady(state: GroundState, index: number, now: number): boolean {
    const obj = objectAt(state, index);
    return !!obj && treeObject(obj) && treeMature(obj, now) && (!obj.picked || now - obj.picked >= FRUIT_GROW_MS);
  }

  const LABELS = {
    weed: '풀 뽑기',
    lay: '흙길 놓기',
    lift: '흙길 걷어내기',
    till: '밭 일구기',
    level: '밭을 풀밭으로 돌리기',
    sow: '씨앗 심기',
    reap: '수확하기',
    fruit: '과일 따기',
    'plant-tree': '묘목 심기',
    'pull-tree': '나무 뽑기',
    rest: '잠깐 쉬기',
    'check-mail': '우체통 열기',
  } satisfies Record<Exclude<GroundOp, `place-${Furniture}` | `lift-${Furniture}`>, string>;

  function landAction(state: GroundState, tool: Tool, index: number, now: number): LandAction | null {
    const obj = objectAt(state, index);
    const action = (op: keyof typeof LABELS): LandAction => ({ op, index, label: LABELS[op] });
    const canEdit = editableCell(index);
    const kind = groundKind(state, index, now);
    if (tool === 'path' && canEdit && (!obj || isFurniture(obj.kind))) {
      if (kind === 'grass') return action('lay');
      if (kind === 'path') return action('lift');
      if (!obj && kind === 'soil') return action('level');
    }
    if (obj) {
      if (treeObject(obj))
        return tool === 'hoe'
          ? action('pull-tree')
          : tool === 'hand' && fruitReady(state, index, now)
            ? action('fruit')
            : null;
      if (!isFurniture(obj.kind)) return null;
      const spec = FURNITURE_SPEC[obj.kind];
      if (tool === obj.kind) return { op: `lift-${obj.kind}`, index, label: spec.take };
      if (tool !== 'hand') return null;
      if (obj.kind === 'mailbox') return action('check-mail');
      return spec.seat ? action('rest') : null;
    }
    if (!canEdit) return null;
    let op: keyof typeof LABELS | null = kind === 'weed' ? 'weed' : null;
    if ((kind === 'grass' || kind === 'path') && isFurniture(tool))
      return { op: `place-${tool}`, index, label: FURNITURE_SPEC[tool].put };
    if (kind === 'grass') op = tool === 'hoe' ? 'till' : tool === 'tree' ? 'plant-tree' : null;
    if (kind === 'soil') op = 'sow';
    if (kind === 'ready' && tool !== 'path') op = 'reap';
    return op ? { op, index, label: LABELS[op] } : null;
  }

  function actionSpot(index: number): Point | undefined {
    return editable.has(index) || WILD_TREES.has(index) ? cellCenter(index) : undefined;
  }

  /** One command changes one cell (or tree). Explicit operations prevent concurrent toggles from undoing each other. */
  function tendGround(state: GroundState, actor: Point, op: unknown, index: unknown, now: number): string | null {
    if (typeof index !== 'number' || !Number.isInteger(index) || typeof op !== 'string') return null;
    const spot = actionSpot(index);
    if (
      !spot ||
      !Number.isFinite(actor.x) ||
      !Number.isFinite(actor.y) ||
      !clear(actor.x, actor.y) ||
      blockedByObject(state, actor.x, actor.y) ||
      Math.hypot(actor.x - spot.x, actor.y - spot.y) > REACH
    )
      return null;
    const obj = objectAt(state, index);
    const kind = groundKind(state, index, now);
    if (editableCell(index) && (!obj || isFurniture(obj.kind))) {
      if (op === 'lay' && kind === 'grass') {
        state.cells[index] = PATH;
        return '길을 놓았어.';
      }
      if (op === 'lift' && kind === 'path') {
        if (weeds.has(index)) state.cells[index] = CLEARED;
        else delete state.cells[index];
        return '길을 걷어 냈어.';
      }
    }
    if (obj) {
      if (op === 'fruit' && fruitReady(state, index, now)) {
        state.objects[index] = { ...obj, picked: now };
        return obj.kind === 'orange' ? '귤을 땄어.' : '사과를 땄어.';
      }
      if (op === 'pull-tree' && treeObject(obj)) {
        if (WILD_TREES.has(index)) state.objects[index] = null;
        else delete state.objects[index];
        return '나무를 뽑았어.';
      }
      const item = lifting(op);
      if (item === obj.kind) {
        // A historical wild-tree cell may now hold furniture; keep its removal tombstone.
        if (WILD_TREES.has(index)) state.objects[index] = null;
        else delete state.objects[index];
        return FURNITURE_SPEC[item].lifted;
      }
      return null;
    }
    if (!editableCell(index)) return null;
    const item = placing(op);
    if ((kind === 'grass' && op === 'plant-tree') || (item && (kind === 'grass' || kind === 'path'))) {
      if (needsPlacementSpace(op) && Math.hypot(actor.x - spot.x, actor.y - spot.y) < 29) return null;
      state.objects[index] = { kind: item ?? 'apple', made: now, picked: 0 };
      return item ? FURNITURE_SPEC[item].placed : '사과 묘목을 심었어.';
    }
    if (op === 'weed' && kind === 'weed') {
      state.cells[index] = CLEARED;
      return '풀을 뽑았어.';
    }
    if (op === 'level' && kind === 'soil') {
      if (weeds.has(index)) state.cells[index] = CLEARED;
      else delete state.cells[index];
      return '흙을 골라서 풀밭으로 되돌렸어.';
    }
    if (op === 'till' && kind === 'grass') {
      state.cells[index] = TILLED;
      return '땅을 일궜어. 씨앗을 심을 수 있어.';
    }
    if (op === 'sow' && kind === 'soil') {
      state.cells[index] = now;
      return '씨앗을 심었어.';
    }
    if (op === 'reap' && kind === 'ready') {
      state.cells[index] = TILLED;
      return '작물을 거뒀어.';
    }
    return null;
  }

  return {
    editableCell,
    WILD_TREES,
    WEEDS,
    objectAt,
    gridObjects,
    hitObject,
    blockedByObject,
    expandLegacyBeds,
    groundKind,
    fruitReady,
    landAction,
    actionSpot,
    tendGround,
  };
}

export const legacyGarden = createGarden(legacyWalkable);
export const {
  editableCell,
  WILD_TREES,
  WEEDS,
  objectAt,
  gridObjects,
  hitObject,
  blockedByObject,
  expandLegacyBeds,
  groundKind,
  fruitReady,
  landAction,
  actionSpot,
  tendGround,
} = legacyGarden;

/** Neighbours for joined dirt paths, with no wraparound at the map edges. */
export function adjoining(index: number): number[] {
  const { x, y } = cellCenter(index);
  return [
    cellAt({ x, y: y - CELL_H }),
    cellAt({ x: x + CELL_W, y }),
    cellAt({ x, y: y + CELL_H }),
    cellAt({ x: x - CELL_W, y }),
  ];
}
