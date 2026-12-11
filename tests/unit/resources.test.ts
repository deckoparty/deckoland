import { expect, test } from 'bun:test';
import { applyAction, createProfile, emptySpace, type User } from '../../src/server/rules';
import { cellCenter, emptyGround, REACH } from '../../src/shared/gardening';
import { legacyLayout, loadLayout } from '../../src/shared/layout';
import { RESOURCE_GROW_MS } from '../../src/shared/resources';
import { ACTION_PLACES } from '../../src/shared/village';

test('new and original islands add rocks only where old work can remain, with no walking changes', () => {
  for (const map of [
    undefined,
    { version: 1, seed: '12345678'.repeat(4) },
    { version: 2, seed: '12345678'.repeat(4) },
  ] as const) {
    const { garden, walking } = loadLayout(map);
    expect(garden.rockCells.size).toBeGreaterThan(6);
    const ground = emptyGround();
    for (const index of garden.rockCells) {
      const p = cellCenter(index);
      expect(garden.rockAt(ground, index)).toBe(true);
      expect(walking.clear(p.x, p.y)).toBe(true);
      expect(garden.blockedByObject(ground, p.x, p.y)).toBe(false);
      expect(garden.hitObject(ground, { x: p.x, y: p.y - 10 }, 1_000_000)).toBe(index);
      ground.cells[index] = -2;
      expect(garden.rockAt(ground, index)).toBe(false);
      expect(garden.groundKind(ground, index, 1_000_000)).toBe('path');
      ground.cells[index] = 900_000;
      expect(garden.rockAt(ground, index)).toBe(false);
      delete ground.cells[index];
      ground.objects[index] = { kind: 'bench', made: 900_000, picked: 0 };
      expect(garden.rockAt(ground, index)).toBe(false);
      expect(garden.objectAt(ground, index)?.kind).toBe('bench');
    }
  }
});

test('server-owned gathering checks purchase, range, empty inventory capacity, regrowth, and does not fell trees', () => {
  const { garden, walking } = legacyLayout;
  const space = emptySpace();
  const resident = (slot: number): User => {
    const profile = createProfile(`resident-${slot}`, slot, '테스트 주민');
    space.profiles.push(profile);
    return { profile, player: { id: String(slot), ...ACTION_PLACES.shop } };
  };
  const a = resident(0);
  const b = resident(1);
  let n = 0;
  const act = (user: User, action: string, now: number, op: string, index?: number) =>
    applyAction(user, space, { id: `resource-${n++}`, action, op, index }, now, [], legacyLayout);
  const stone = [...garden.rockCells][0]!;
  const plot = cellCenter(stone);
  const now = 20_000;
  expect(act(a, 'buy', now, 'axe').result.ok).toBe(true);
  expect(act(a, 'buy', now, 'pickaxe').result.ok).toBe(true);
  expect(act(b, 'buy', now, 'pickaxe').result.ok).toBe(true);
  expect(a.profile.coins).toBe(0);
  expect(act(a, 'tend', now, 'chip-rock', stone).result.ok).toBe(false);
  a.player.x = b.player.x = plot.x;
  a.player.y = b.player.y = plot.y;
  expect(act(a, 'tend', now, 'chip-rock', stone).result.ok).toBe(true);
  expect(a.profile.pocket.stone).toBe(2);
  expect(act(b, 'tend', now + RESOURCE_GROW_MS.stone - 1, 'chip-rock', stone).result.ok).toBe(false);
  expect(b.profile.pocket.stone).toBe(0);
  expect(act(b, 'tend', now + RESOURCE_GROW_MS.stone, 'chip-rock', stone).result.ok).toBe(true);
  const tree = [...garden.WILD_TREES.keys()].find((index) => {
    const p = cellCenter(index);
    return walking.clear(p.x, p.y + 29) && !garden.blockedByObject(space.ground, p.x, p.y + 29);
  })!;
  const p = cellCenter(tree);
  Object.assign(a.player, { x: p.x, y: p.y + 29 });
  Object.assign(b.player, { x: p.x, y: p.y + 29 });
  const before = garden.objectAt(space.ground, tree);
  expect(act(b, 'tend', now, 'gather-wood', tree).result.ok).toBe(false);
  a.profile.pocket.wood = 98;
  expect(act(a, 'tend', now, 'gather-wood', tree).result.ok).toBe(false);
  a.profile.pocket.wood = 0;
  expect(act(a, 'tend', now, 'gather-wood', tree).result.ok).toBe(true);
  expect(a.profile.pocket.wood).toBe(2);
  expect(garden.objectAt(space.ground, tree)).toEqual(before!);
  expect(garden.fruitReady(space.ground, tree, now)).toBe(true);
  Object.assign(a.player, { x: p.x, y: p.y + REACH + 1 });
  expect(act(a, 'tend', now + RESOURCE_GROW_MS.wood, 'gather-wood', tree).result.ok).toBe(false);
});
