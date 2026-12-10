import { describe, expect, test } from 'bun:test';
import { plan, visibleLine } from '../../src/client/world';
import { CELL_H, CELL_W, cellAt, cellCenter } from '../../src/shared/grid';
import { gridShape } from '../../src/shared/grid-terrain';
import { HARBOR, onIsland } from '../../src/shared/island';
import { loadLayout } from '../../src/shared/layout';
import { mapRecipeSchema, newMapRecipe, upgradeMap } from '../../src/shared/map-recipe';
import { villageMap } from '../../src/shared/village';
import { BRIDGE_LANDING } from '../../src/shared/walkable';

describe('A grid terrain', () => {
  test('existing cell IDs, legacy geometry and the version-one factory are unchanged', () => {
    expect(newMapRecipe().version).toBe(1);
    expect(mapRecipeSchema.safeParse({ ...newMapRecipe(), version: 9 }).success).toBe(false);
    const seed = '0123456789abcdef'.repeat(2);
    expect(loadLayout().terrain.grid).toBeUndefined();
    expect(loadLayout({ seed, version: 1 }).terrain.grid).toBeUndefined();
    for (const id of [0, 66, 67, 2700, 4298, 4950, 6000, 6559]) expect(cellAt(cellCenter(id))).toBe(id);
  });

  test('the A finish keeps every old walkable edge, editable cell and natural object', () => {
    for (const source of [undefined, { version: 1, seed: '3'.repeat(32) }] as const) {
      const old = loadLayout(source);
      const map = upgradeMap(source);
      const next = loadLayout(map);
      expect(upgradeMap(map)).toBe(map);
      expect(next.terrain.grid).toBeDefined();
      expect(next.terrain.shore).toEqual(old.terrain.shore);
      expect(next.terrain.river).toEqual(old.terrain.river);
      for (let y = -440; y <= 1400; y += 19) {
        for (let x = -1770; x <= 1630; x += 23) {
          expect(next.walking.clear(x, y)).toBe(old.walking.clear(x, y));
          expect(next.walking.isWater(x, y)).toBe(old.walking.isWater(x, y));
        }
      }
      const ground = { cells: {}, objects: {} };
      expect([...next.garden.gridObjects(ground)]).toEqual([...old.garden.gridObjects(ground)]);
      expect(next.garden.WEEDS).toEqual(old.garden.WEEDS);
      for (let i = 0; i < 6560; i++) expect(next.garden.editableCell(i)).toBe(old.garden.editableCell(i));
    }
  });

  test('rounded contours match point checks, including holes and disconnected islands', () => {
    const shape = gridShape((x, y) => {
      const col = Math.round((x - 22 - 22) / CELL_W);
      const row = Math.round((y - CELL_H / 2) / CELL_H);
      return (col >= 1 && col <= 3 && row >= 1 && row <= 3 && !(col === 2 && row === 2)) || (col === 4 && row === 4);
    });
    expect(shape.rings).toHaveLength(3);
    for (let x = -60; x <= 280; x += 3) {
      for (let y = 0; y <= 230; y += 3) {
        const painted = shape.rings.filter((ring) => onIsland(x, y, ring)).length % 2 === 1;
        expect(shape.contains(x, y)).toBe(painted);
      }
    }
  });

  test('the southern cove has a wide walkable beach without moving the land contour', () => {
    const { terrain, walking } = loadLayout({ seed: '3'.repeat(32), version: 2 });
    const grid = terrain.grid!;
    const centerColumn = 484;
    const dryRows = Array.from({ length: 12 }, (_, i) => 1044 + i * CELL_H).filter(
      (y) => grid.beach.contains(centerColumn, y) && !walking.isWater(centerColumn, y),
    );
    expect(dryRows.length).toBeGreaterThanOrEqual(5);
    expect(dryRows.at(-1)! - dryRows[0]!).toBeGreaterThanOrEqual(4 * CELL_H);
    expect(grid.beach.contains(centerColumn, 970)).toBe(false);
    expect(grid.beach.contains(HARBOR.x, HARBOR.y)).toBe(true);
    expect(walking.isWater(HARBOR.x, HARBOR.y)).toBe(false);
  });

  test('new preview palms keep entrances open without adding blockers to old recipes', () => {
    const seed = '3'.repeat(32);
    const plain = loadLayout({ seed, version: 2 });
    const newPreview = newMapRecipe(2);
    expect(newPreview).toMatchObject({ version: 2, grove: 'coastal-palms' });
    const grown = loadLayout({ seed, version: 2, grove: 'coastal-palms' }, plain);
    const natural = plain.terrain.roots;
    expect(grown).not.toBe(plain);
    expect(grown.terrain.roots.slice(0, natural.length)).toEqual([...natural]);
    const additions = grown.terrain.roots.slice(natural.length);
    expect(additions.some((p) => p.x < -1400)).toBe(true);
    expect(additions.some((p) => p.y > 1120 && p.x > 0)).toBe(true);
    for (const p of additions) {
      expect(p.kind).toBe('palm');
      expect(grown.terrain.grid!.beach.contains(p.x, p.y)).toBe(true);
      expect(plain.walking.clear(p.x, p.y)).toBe(true);
      expect(grown.walking.clear(p.x, p.y)).toBe(false);
    }
    expect(grown.walking.clear(HARBOR.x, HARBOR.y)).toBe(true);
    expect(grown.walking.clear(grown.terrain.places.south!.x, grown.terrain.places.south!.y)).toBe(true);
  });

  test('two Deckos can cross abreast without opening the river or reserving saved cells', () => {
    const seed = '3'.repeat(32);
    const { x, y, w, h } = BRIDGE_LANDING;
    for (const recipe of [
      undefined,
      { version: 1, seed },
      { version: 2, seed },
      { version: 2, seed, source: 'v1' },
      { version: 2, seed, source: 'legacy' },
    ] as const) {
      const { walking, garden } = loadLayout(recipe);
      for (const lane of [y + 13, y + h - 13]) {
        expect(visibleLine({ x: x - 12, y: lane }, { x: x + w + 12, y: lane }, walking.clear)).toBe(true);
      }
      const mid = x + w / 2;
      expect(walking.isWater(mid, y - 1)).toBe(true);
      expect(walking.isWater(mid, y + h + 1)).toBe(true);
      expect(garden.landAction({ cells: {}, objects: {} }, 'path', cellAt({ x: mid, y: y + 13 }), Date.now())).toBe(
        null,
      );
      expect(garden.landAction({ cells: {}, objects: {} }, 'path', cellAt({ x: mid, y: y + h - 13 }), Date.now())).toBe(
        null,
      );
    }
  });

  test('launch anchors stay dry, bridge spans water, and a true walk routes over the crossing', () => {
    for (const prefix of ['0', '3', 'a', 'f']) {
      const seed = prefix.repeat(32);
      const { terrain, walking } = loadLayout({ seed, version: 2 });
      const grid = terrain.grid!;
      expect(grid.river.rings).toHaveLength(1);
      for (const door of [HARBOR, ...villageMap.homes.map(({ door }) => door)]) {
        expect(walking.isWater(door.x, door.y)).toBe(false);
      }
      const { x, y, w, h } = BRIDGE_LANDING;
      const mid = { x: x + w / 2, y: y + h / 2 };
      expect(grid.river.contains(mid.x, mid.y)).toBe(true);
      expect(walking.isWater(mid.x, mid.y)).toBe(false);
      expect(walking.isWater(mid.x, y - 21)).toBe(true);
      const walk = (px: number, py: number) => walking.clear(px, py, [0]);
      const from = { x: x - 33, y: y - 70 };
      const to = { x: x + w + 33, y: y - 70 };
      expect(visibleLine(from, to, walk)).toBe(false);
      const route = plan(from, to, walk);
      expect(route.length).toBeGreaterThan(1);
      expect(route.at(-1)).toEqual(to);
      let previous = from;
      for (const next of route) {
        expect(visibleLine(previous, next, walk)).toBe(true);
        previous = next;
      }
    }
  });
});
