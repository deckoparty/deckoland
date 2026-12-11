import { expect, test } from 'bun:test';
import { GROW_MS } from '../../src/shared/content';
import {
  adjoining,
  blockedByObject,
  cellAt,
  cellCenter,
  editableCell,
  emptyGround,
  expandLegacyBeds,
  FRUIT_GROW_MS,
  fruitReady,
  groundKind,
  groundSchema,
  hitObject,
  landAction,
  objectAt,
  TREE_GROW_MS,
  tendGround,
} from '../../src/shared/gardening';
import { canSpend, pocketSchema, settlePocket } from '../../src/shared/pocket';

const now = 1_000_000;
const patch = { x: 528, y: 486 };
const index = cellAt(patch);

test('turns ordinary grass into beds, crops, or a path; rejects duplicate and out-of-range work', () => {
  const state = emptyGround();
  expect(cellCenter(index)).toEqual(patch);
  expect(landAction(state, 'hoe', index, now)?.op).toBe('till');
  expect(tendGround(state, { x: 0, y: 500 }, 'till', index, now)).toBeNull();
  expect(tendGround(state, patch, 'sow', index, now)).toBeNull();
  expect(tendGround(state, patch, 'till', index, now)).toBeTruthy();
  expect(tendGround(state, patch, 'till', index, now)).toBeNull();
  expect(tendGround(state, patch, 'sow', index, now)).toBeTruthy();
  expect(tendGround(state, patch, 'reap', index, now + GROW_MS - 1)).toBeNull();
  expect(tendGround(state, patch, 'reap', index, now + GROW_MS)).toBeTruthy();
  expect(groundKind(state, index, now + GROW_MS)).toBe('soil');
  expect(tendGround(state, patch, 'level', index, now)).toBeTruthy();
  expect(tendGround(state, patch, 'lay', index, now)).toBeTruthy();
  expect(tendGround(state, patch, 'lay', index, now)).toBeNull();
  expect(tendGround(state, patch, 'lift', index, now)).toBeTruthy();
  expect(groundKind(state, index, now)).toBe('grass');
});

test('weeds stay pulled through other edits and cannot be recreated by lifting a path', () => {
  const pos = { x: 440, y: 522 };
  const cell = cellAt(pos);
  const state = emptyGround();
  expect(groundKind(state, cell, now)).toBe('weed');
  expect(tendGround(state, pos, 'lay', cell, now)).toBeNull();
  for (const op of ['weed', 'lay', 'lift']) expect(tendGround(state, pos, op, cell, now)).toBeTruthy();
  expect(groundKind(groundSchema.parse(JSON.parse(JSON.stringify(state))), cell, now)).toBe('grass');
});

test('protects river, bridge, houses and scenery, but makes the old garden editable', () => {
  for (const p of [
    { x: 970, y: 250 },
    { x: 930, y: 511 },
    { x: 441, y: 362 },
    { x: 373, y: 571 },
    { x: -1800, y: 920 },
    { x: -1350, y: 350 },
  ]) {
    expect(editableCell(cellAt(p))).toBe(false);
    expect(tendGround(emptyGround(), p, 'till', cellAt(p), now)).toBeNull();
  }
});

test('west coast edits use additive IDs and can join old paths across the grid seam', () => {
  const coast = { x: -1276, y: 918 };
  const old = { x: -1232, y: 918 };
  const a = cellAt(coast);
  const b = cellAt(old);
  expect(a).toBe(6519);
  expect(b).toBe(1675);
  expect(cellCenter(a)).toEqual(coast);
  expect(cellCenter(b)).toEqual(old);
  expect(adjoining(a)[1]).toBe(b);
  expect(adjoining(b)[3]).toBe(a);
  const ground = emptyGround();
  expect(tendGround(ground, coast, 'lay', a, now)).toBeTruthy();
  expect(tendGround(ground, coast, 'lay', b, now)).toBeTruthy();
  expect(groundSchema.parse(JSON.parse(JSON.stringify(ground))).cells).toEqual({ [a]: -2, [b]: -2 });
});

test('coastal furniture can be placed, saved, and lifted, keeping old pocket counts', () => {
  const pocket = pocketSchema.parse({ seeds: 2, saplings: 0, benches: 1, mats: 0 });
  expect(pocket).toEqual({
    seeds: 2,
    saplings: 0,
    benches: 1,
    mats: 0,
    flowers: 6,
    fences: 12,
    lanterns: 4,
    mailboxes: 1,
    hoes: 0,
    rods: 0,
    pathKits: 0,
    axes: 0,
    pickaxes: 0,
    carts: 0,
    chameleons: 0,
    stone: 0,
    wood: 0,
  });
  const coast = { x: -1584, y: 918 };
  const cell = cellAt(coast);
  const near = { x: coast.x, y: coast.y - 36 };
  let ground = emptyGround();
  for (const [kind, key] of [
    ['flowers', 'flowers'],
    ['fence', 'fences'],
    ['lantern', 'lanterns'],
  ] as const) {
    const count = pocket[key];
    const put = `place-${kind}` as const;
    expect(landAction(ground, kind, cell, now)?.op).toBe(put);
    if (kind !== 'flowers') expect(tendGround(ground, coast, put, cell, now)).toBeNull();
    expect(canSpend(pocket, put)).toBe(true);
    expect(tendGround(ground, near, put, cell, now)).toBeTruthy();
    settlePocket(pocket, put);
    expect(pocket[key]).toBe(count - 1);
    ground = groundSchema.parse(JSON.parse(JSON.stringify(ground)));
    expect(objectAt(ground, cell)?.kind).toBe(kind);
    expect(blockedByObject(ground, coast.x, coast.y)).toBe(kind !== 'flowers');
    expect(landAction(ground, 'hand', cell, now)).toBeNull();
    const take = `lift-${kind}` as const;
    expect(landAction(ground, kind, cell, now)?.op).toBe(take);
    expect(tendGround(ground, near, take, cell, now)).toBeTruthy();
    settlePocket(pocket, take);
    expect(pocket[key]).toBe(count);
  }
});

test('wild fruit regrows; trees can be pulled and replanted on a free tile', () => {
  const state = emptyGround();
  const index = cellAt({ x: 484, y: 90 });
  const near = { x: 484, y: 124 };
  expect(hitObject(state, { x: 484, y: 39 }, now)).toBe(index);
  expect(tendGround(state, near, 'fruit', index, now)).toBe('사과를 땄어요.');
  expect(tendGround(state, near, 'fruit', index, now)).toBeNull();
  expect(fruitReady(state, index, now + FRUIT_GROW_MS - 1)).toBe(false);
  expect(fruitReady(state, index, now + FRUIT_GROW_MS)).toBe(true);
  expect(tendGround(state, near, 'pull-tree', index, now)).toBeTruthy();
  expect(objectAt(state, index)).toBeNull();
  expect(groundSchema.safeParse(JSON.parse(JSON.stringify(state))).success).toBe(true);

  const tree = cellAt({ x: 528, y: 486 });
  expect(tendGround(state, { x: 528, y: 521 }, 'plant-tree', tree, now)).toBeTruthy();
  expect(fruitReady(state, tree, now + TREE_GROW_MS - 1)).toBe(false);
  expect(fruitReady(state, tree, now + TREE_GROW_MS)).toBe(true);
});

test('benches and mats occupy real cells and the original crop timers migrate', () => {
  const state = expandLegacyBeds([now]);
  expect(Object.values(state.cells)).toEqual([now]);
  expect(editableCell(cellAt({ x: 490, y: 678 }))).toBe(true);
  const near = { x: 528, y: 521 };
  expect(tendGround(state, patch, 'place-bench', index, now)).toBeNull();
  expect(tendGround(state, near, 'place-bench', index, now)).toBeTruthy();
  expect(tendGround(state, near, 'place-mat', index, now)).toBeNull();
  expect(objectAt(state, index)?.kind).toBe('bench');
  expect(tendGround(state, near, 'lift-bench', index, now)).toBeTruthy();
  expect(tendGround(state, near, 'place-mat', index, now)).toBeTruthy();
  expect(objectAt(state, index)?.kind).toBe('mat');
});

test('a new mailbox starts in the bag; the path and postbox are independent saved layers', () => {
  const state = emptyGround();
  const near = { x: patch.x, y: patch.y + 36 };
  const bag = pocketSchema.parse({ seeds: 2, saplings: 0, benches: 1, mats: 0 });
  expect(objectAt(state, index)).toBeNull();
  expect(bag.mailboxes).toBe(1);
  expect(tendGround(state, near, 'lay', index, now)).toBeTruthy();
  expect(landAction(state, 'mailbox', index, now)?.op).toBe('place-mailbox');
  expect(tendGround(state, near, 'place-mailbox', index, now)).toBe('우체통을 놓았어요.');
  settlePocket(bag, 'place-mailbox');
  expect(canSpend(bag, 'place-mailbox')).toBe(false);
  expect(tendGround(state, near, 'place-mailbox', index, now)).toBeNull();
  const saved = groundSchema.parse(JSON.parse(JSON.stringify(state)));
  expect(landAction(saved, 'hand', index, now)?.op).toBe('check-mail');
  expect(blockedByObject(saved, patch.x, patch.y)).toBe(true);
  expect(tendGround(saved, near, 'lift', index, now)).toBeTruthy();
  expect(objectAt(saved, index)?.kind).toBe('mailbox');
  expect(landAction(saved, 'path', index, now)?.op).toBe('lay');
  expect(tendGround(saved, near, 'lay', index, now)).toBeTruthy();
  expect(tendGround(saved, near, 'lift-mailbox', index, now)).toBe('우체통을 거뒀어요.');
  settlePocket(bag, 'lift-mailbox');
  expect(groundKind(saved, index, now)).toBe('path');
  expect(bag.mailboxes).toBe(1);
});
