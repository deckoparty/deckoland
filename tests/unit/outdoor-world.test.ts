import { expect, test } from 'bun:test';
import { applyAction, createProfile, emptySpace, type User } from '../../src/server/rules';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { cellAt, cellCenter, groundSchema, legacyGarden, outdoorAt } from '../../src/shared/gardening';
import { loadLayout } from '../../src/shared/layout';
import { type OutdoorRotation, outdoorConnectorTarget, outdoorPlacementCells } from '../../src/shared/outdoor-catalog';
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

test('real stair landings reserve both tiers, restore free two-way walking, and release the edge on pickup', () => {
  const space = emptySpace();
  const profile = createProfile('hash', 0, '집주인');
  profile.pocket.outdoor = { ramp: 1 };
  const legacy = cellAt({ x: -1584, y: 918 });
  const user: User = { profile, player: { id: 'p', ...cellCenter(legacy) } };
  const input = { id: 'ramp', action: 'tend', op: 'place-outdoor', kind: 'ramp', index: legacy, rotation: 2 };
  expect(applyAction(user, space, input, 1000).result.ok).toBe(false);
  expect(profile.pocket.outdoor).toEqual({ ramp: 1 });

  space.map = { version: 4, seed: 'e9553817880e93a3b5c1113df5d3a0f5', family: 'inlet' };
  const { terrain, walking, garden } = loadLayout(space.map);
  const elevation = terrain.elevation!;
  const move = () =>
    createElevationMovement(
      elevation,
      space.ground,
      (x, y) => walking.clear(x, y) && !garden.blockedByObject(space.ground, x, y),
    );
  const initial = move();
  let landings: { low: number; high: number; rotation: OutdoorRotation } | undefined;
  for (const low of elevation.blueprint.cellIds) {
    if (!garden.editableCell(low)) continue;
    for (const rotation of [0, 1, 2, 3] as const) {
      const high = outdoorConnectorTarget(low, rotation);
      if (high === undefined || !garden.editableCell(high) || !initial.canPlaceConnector(low, high)) continue;
      const from = cellCenter(low);
      const pocket = { ...profile.pocket };
      if (garden.tendOutdoor({ ...space.ground }, pocket, from, '0', 'place-outdoor', low, 'ramp', rotation).ok) {
        landings = { low, high, rotation };
        break;
      }
    }
    if (landings) break;
  }
  expect(landings).toBeDefined();
  const { low, high, rotation } = landings!;
  const lowPoint = cellCenter(low);
  const highPoint = cellCenter(high);
  Object.assign(user.player, highPoint);
  expect(initial.segment(lowPoint, highPoint)).toBe(false);
  expect(
    applyAction(user, space, { ...input, id: 'reversed', index: high, rotation: (rotation + 2) % 4 }, 1001).result.ok,
  ).toBe(false);
  expect(profile.pocket.outdoor).toEqual({ ramp: 1 });
  Object.assign(user.player, lowPoint);
  expect(applyAction(user, space, { ...input, id: 'placed', index: low, rotation }, 1002).result.ok).toBe(true);
  expect(profile.pocket.outdoor).toEqual({});
  expect(outdoorPlacementCells(outdoorAt(space.ground, high)!)).toEqual([low, high]);
  space.ground = groundSchema.parse(JSON.parse(JSON.stringify(space.ground)));
  const saved = move();
  expect(saved.segment(lowPoint, highPoint)).toBe(true);
  expect(saved.segment(highPoint, lowPoint)).toBe(true);
  expect(
    applyAction(user, space, { id: 'lift', action: 'tend', op: 'lift-outdoor', index: high }, 1003).result.ok,
  ).toBe(true);
  expect(profile.pocket.outdoor).toEqual({ ramp: 1 });
  expect(move().segment(lowPoint, highPoint)).toBe(false);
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
