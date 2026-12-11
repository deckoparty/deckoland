import { expect, test } from 'bun:test';
import { makeTerraceArt, type TerraceTier } from '../../src/client/render/terrace-art';
import { CELL_H, CELL_W, cellAt, cellCenter } from '../../src/shared/grid';

test('face appears only on a raised tile toward lower dry ground and disappears on a connector', () => {
  const cell = cellAt({ x: 440, y: 522 });
  const p = cellCenter(cell);
  const south = cellAt({ x: p.x, y: p.y + CELL_H });
  const east = cellAt({ x: p.x + CELL_W, y: p.y });
  const west = cellAt({ x: p.x - CELL_W, y: p.y });
  const levels = new Map<number, TerraceTier>([
    [cell, 2],
    [south, 0],
    [east, 1],
    [west, 2],
  ]);
  const art = makeTerraceArt(
    (id) => levels.get(id) ?? null,
    (a, b) => a === cell && b === east,
  );
  expect(art.layers.map(({ rings }) => rings.length)).toEqual([1, 1]);
  expect(
    art.faces.filter((face) => face.cell === cell).map(({ side, neighbor, drop }) => ({ side, neighbor, drop })),
  ).toEqual([{ side: 'south', neighbor: south, drop: 2 }]);
});

test('flat and legacy water-only lookups render no new ground', () => {
  expect(makeTerraceArt(() => 0).faces).toEqual([]);
  expect(makeTerraceArt(() => null).layers.every(({ rings }) => rings.length === 0)).toBe(true);
});
