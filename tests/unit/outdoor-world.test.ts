import { expect, test } from 'bun:test';
import { applyAction, createProfile, emptySpace, type User } from '../../src/server/rules';
import { cellAt, cellCenter, groundSchema, legacyGarden, outdoorAt } from '../../src/shared/gardening';
import { legacyLayout } from '../../src/shared/layout';
import { outdoorPlacementCells } from '../../src/shared/outdoor-catalog';
import { pocketSchema } from '../../src/shared/pocket';
import { ACTION_PLACES } from '../../src/shared/village';

test('buy, rotate, share, collide, and recover an owned furnishing through world rules', () => {
  const space = emptySpace();
  const profile = createProfile('private-hash', 0, '집주인');
  const guest = createProfile('another-hash', 1, '손님');
  const user: User = { profile, player: { id: 'host', ...ACTION_PLACES.shop } };
  space.profiles = [profile, guest];
  profile.coins = 200;
  const item = { op: 'outdoor:cliff-rail' };
  const act = (
    id: string,
    action: string,
    extras: Record<string, unknown> = {},
    others = [] as { x: number; y: number }[],
  ) => applyAction(user, space, { id, action, ...extras }, 1000, others);
  expect(space.ground.outdoor).toBeUndefined();
  expect(profile.pocket.outdoor).toBeUndefined();
  expect(act('buy', 'buy', item).result.ok).toBe(true);
  expect(profile.coins).toBe(168);
  expect(profile.pocket.outdoor).toEqual({ 'cliff-rail': 1 });
  expect(profile.pocket.lanterns).toBe(4);

  const anchor = cellAt({ x: -1584, y: 918 });
  const placement = { op: 'place-outdoor', kind: 'cliff-rail', index: anchor, rotation: 1 };
  expect(act('from-shop', 'tend', placement).result.ok).toBe(false);
  const p = cellCenter(anchor);
  user.player = { id: 'host', x: p.x + 44, y: p.y };
  const below = { x: p.x, y: p.y + 36 };
  const second = cellAt(below);
  expect(act('bad-rotation', 'tend', { ...placement, rotation: 9 }).result.ok).toBe(false);
  expect(act('occupied', 'tend', placement, [below]).result.ok).toBe(false);
  expect(act('placed', 'tend', placement)).toMatchObject({ result: { ok: true }, publicChanged: true });
  expect(outdoorAt(space.ground, second)).toEqual({ id: 'cliff-rail', anchor, rotation: 1, ownerId: '0' });
  expect(legacyGarden.blockedByObject(space.ground, below.x, below.y)).toBe(true);
  expect(profile.pocket.outdoor).toEqual({});
  expect(JSON.stringify(space.ground)).not.toContain('private-hash');
  expect(act('again', 'tend', placement).result.ok).toBe(false);
  const stolen = applyAction(
    { profile: guest, player: user.player },
    space,
    { id: 'deny-lift', action: 'tend', op: 'lift-outdoor', index: second },
    1001,
  );
  expect(stolen.result.ok).toBe(false);
  expect(guest.pocket.outdoor).toBeUndefined();
  const saved = groundSchema.parse(JSON.parse(JSON.stringify(space.ground)));
  expect(outdoorAt(saved, second)?.id).toBe('cliff-rail');
  expect(act('lifted', 'tend', { op: 'lift-outdoor', index: second }).result.ok).toBe(true);
  expect(profile.pocket.outdoor).toEqual({ 'cliff-rail': 1 });
  expect(outdoorAt(space.ground, second)).toBeUndefined();
  expect(legacyGarden.blockedByObject(space.ground, below.x, below.y)).toBe(false);
  expect(act('lift-again', 'tend', { op: 'lift-outdoor', index: second }).result.ok).toBe(false);
});

test('legacy stairs require a current world connector adapter; placed edge reserves both cells', () => {
  const space = emptySpace();
  const profile = createProfile('hash', 0, '집주인');
  profile.pocket.outdoor = { ramp: 1 };
  const anchor = cellAt({ x: -1584, y: 918 });
  const { x, y } = cellCenter(anchor);
  const player = { id: 'p', x: x + 44, y };
  const user = { profile, player };
  const input = { id: 'ramp-denied', action: 'tend', op: 'place-outdoor', kind: 'ramp', index: anchor, rotation: 2 };
  expect(applyAction(user, space, input, 1000).result.ok).toBe(false);
  expect(space.ground.outdoor).toBeUndefined();
  const high = cellAt({ x, y: y + 36 });
  expect(
    applyAction(
      user,
      space,
      { ...input, id: 'ramp-placed' },
      1001,
      [],
      legacyLayout,
      (a, b) => a === anchor && b === high,
    ).result.ok,
  ).toBe(true);
  expect(outdoorPlacementCells(outdoorAt(space.ground, high)!)).toEqual([anchor, high]);
  expect(legacyGarden.blockedByObject(space.ground, x, y + 36)).toBe(false);
});

test('old saves stay empty and invalid saved footprint overlays fail to load', () => {
  const stock = pocketSchema.parse({ seeds: 10, saplings: 0, benches: 0, mats: 0 });
  expect(stock.outdoor).toBeUndefined();
  expect(groundSchema.parse({ cells: {}, objects: {} }).outdoor).toBeUndefined();
  const anchor = cellAt({ x: -1584, y: 918 });
  const bad = { anchor, id: 'lantern', rotation: 0, ownerId: 'private' };
  expect(groundSchema.safeParse({ cells: {}, outdoor: { [anchor]: bad } }).success).toBe(false);
  expect(groundSchema.safeParse({ cells: {}, outdoor: { [anchor + 1]: { ...bad, ownerId: '0' } } }).success).toBe(
    false,
  );
});
