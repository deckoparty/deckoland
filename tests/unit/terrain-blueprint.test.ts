import { expect, test } from 'bun:test';
import { CELL_H, CELL_W, cellAt, cellCenter } from '../../src/shared/grid';
import { loadLayout } from '../../src/shared/layout';
import { mapRecipeSchema } from '../../src/shared/map-recipe';
import { createTerrainBlueprint, TERRAIN_FAMILIES, type TerrainBlueprint } from '../../src/shared/terrain-blueprint';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';
const neighbors = (id: number) => {
  const { x, y } = cellCenter(id);
  return [
    cellAt({ x: x + CELL_W, y }),
    cellAt({ x: x - CELL_W, y }),
    cellAt({ x, y: y + CELL_H }),
    cellAt({ x, y: y - CELL_H }),
  ].filter((n) => n >= 0);
};
function flood(start: number, allow: (from: number, to: number) => boolean) {
  const visited = new Set([start]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const n of neighbors(queue[i]!)) {
      if (visited.has(n) || !allow(queue[i]!, n)) continue;
      visited.add(n);
      queue.push(n);
    }
  }
  return visited;
}
function pondCount(map: TerrainBlueprint) {
  const unseen = new Set(map.cellIds.filter((id) => map.tileAt(id)?.surface === 'pond'));
  let count = 0;
  while (unseen.size) {
    for (const id of flood(unseen.values().next().value!, (_, to) => unseen.has(to))) unseen.delete(id);
    count++;
  }
  return count;
}

test('identical recipe retains a checksum and all original world/grid IDs', () => {
  const checksums = ['41d91ebc', '2faadb4b', '3d6af8df', 'b16b6807'];
  for (const [i, family] of TERRAIN_FAMILIES.entries()) {
    const a = createTerrainBlueprint(seed, family);
    const b = createTerrainBlueprint(seed, family);
    expect(a.checksum).toBe(checksums[i]!);
    expect(a.checksum).toBe(b.checksum);
    expect(a.starterRoutes).toEqual(b.starterRoutes);
    expect(a.cellIds.every((id) => cellAt(cellCenter(id)) === id)).toBe(true);
    expect(a.heightAt(-1)).toBeNull();
    expect(a.canWalkEdge(-1, a.anchors.plaza!)).toBe(false);
  }
  expect(createTerrainBlueprint(seed).family).toBe(createTerrainBlueprint(seed).family);
  expect(() => createTerrainBlueprint('bad')).toThrow();
});

test('inlet, waterfalls, disconnected ponds and peninsula have different water structure and land masks', () => {
  const maps = TERRAIN_FAMILIES.map((f) => createTerrainBlueprint(seed, f));
  expect(maps[1]!.waterfalls.length).toBeGreaterThan(2);
  expect(maps[2]!.waterfalls).toHaveLength(0);
  expect(pondCount(maps[2]!)).toBeGreaterThanOrEqual(5);
  expect(pondCount(maps[0]!)).toBeLessThan(pondCount(maps[2]!));
  expect(
    maps[2]!.cellIds.some((id) => {
      const tile = maps[2]!.tileAt(id);
      return tile?.surface === 'ground' && tile.marsh;
    }),
  ).toBe(true);
  for (let i = 0; i < maps.length; i++) {
    for (let j = i + 1; j < maps.length; j++) {
      const other = maps[j]!;
      const difference = maps[i]!.cellIds.filter(
        (id) => (maps[i]!.tileAt(id)?.surface === 'sea') !== (other.tileAt(id)?.surface === 'sea'),
      );
      expect(difference.length).toBeGreaterThan(180);
    }
  }
});

test('all starter anchors, coast and both bridge ends are connected on ground level without ramps, and terraces have ramp access', () => {
  for (let i = 0; i < 64; i++) {
    const testSeed = (i * 104729 + 1).toString(16).padStart(32, '0');
    for (const family of TERRAIN_FAMILIES) {
      const blueprint = createTerrainBlueprint(testSeed, family);
      const root = blueprint.anchors.plaza!;
      const low = flood(root, (a, b) => blueprint.heightAt(b) === 0 && blueprint.canWalkEdge(a, b));
      const all = flood(root, blueprint.canWalkEdge);
      const reachable = blueprint.cellIds.filter((id) => blueprint.heightAt(id) !== null);
      expect(
        Object.entries(blueprint.anchors).filter(([, id]) => !low.has(id)),
        `${family}:${testSeed}`,
      ).toEqual([]);
      expect(
        blueprint.cellIds.filter((id) => blueprint.heightAt(id) === 2).length,
        `${family}:${testSeed}`,
      ).toBeGreaterThan(15);
      expect(
        reachable.filter((id) => !all.has(id)),
        `${family}:${testSeed}`,
      ).toEqual([]);
      for (const [name, route] of Object.entries(blueprint.starterRoutes)) {
        expect(route[0]).toBe(root);
        expect(route.at(-1)).toBe(blueprint.anchors[name]);
        expect(
          route.every(
            (id, step) => blueprint.heightAt(id) === 0 && (!step || blueprint.canWalkEdge(route[step - 1]!, id)),
          ),
        ).toBe(true);
      }
      for (const { lower, upper } of blueprint.ramps) {
        expect(blueprint.heightAt(upper)! - blueprint.heightAt(lower)!).toBe(1);
        expect(blueprint.canWalkEdge(upper, lower)).toBe(true);
        expect(blueprint.canWalkEdge(lower, upper)).toBe(true);
      }
      for (const id of blueprint.cellIds) {
        const a = blueprint.heightAt(id);
        for (const n of neighbors(id)) {
          const b = blueprint.heightAt(n);
          if (a === null || b === null || Math.abs(a - b) > 1) expect(blueprint.canWalkEdge(id, n)).toBe(false);
        }
      }
    }
  }
}, 20_000);

test('legacy recipes and selected existing furniture IDs have not been opted into the prototype', () => {
  for (const version of [1, 2, 3] as const) {
    const recipe = { version, seed };
    expect(mapRecipeSchema.parse(recipe)).toEqual(recipe);
    const { garden } = loadLayout(recipe);
    const id = cellAt({ x: 528, y: 486 });
    expect(cellAt(cellCenter(id))).toBe(id);
    expect(typeof garden.landAction).toBe('function');
  }
  expect(mapRecipeSchema.safeParse({ version: 5, seed }).success).toBe(false);
});
