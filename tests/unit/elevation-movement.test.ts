import { expect, test } from 'bun:test';
import { createElevationMovement } from '../../src/shared/elevation-movement';
import { CELL_H, CELL_W, cellAt, cellCenter, X0 } from '../../src/shared/grid';
import type { Point } from '../../src/shared/map';

const id = (x: number, y: number) => cellAt({ x: X0 + (x + 0.5) * CELL_W, y: (y + 0.5) * CELL_H });
const lower = id(3, 5);
const shelf = id(4, 5);
const diagonal = id(4, 6);
const side = id(3, 6);
const beforeCliff = { x: cellCenter(lower).x + CELL_W / 2 - 3, y: cellCenter(lower).y };

test('segments and click routes do not jump a cliff or cut through its diagonal corners', () => {
  const tiers = new Map([
    [lower, 0],
    [shelf, 1],
    [side, 0],
    [diagonal, 1],
  ] as const);
  const tileTier = (cell: number) => tiers.get(cell) ?? null;
  const elevation = {
    blueprint: {
      heightAt: tileTier,
      canWalkEdge: (a: number, b: number) =>
        tileTier(a) !== null &&
        tileTier(a) === tileTier(b) &&
        Math.abs(cellCenter(a).x - cellCenter(b).x) + Math.abs(cellCenter(a).y - cellCenter(b).y) <= CELL_W,
      tileAt: (cell: number) => ({ surface: tileTier(cell) !== null ? 'ground' : 'sea' }),
    },
    heightAt: (x: number, y: number) => tileTier(cellAt({ x, y })),
  };
  const move = createElevationMovement(elevation, {}, () => true);
  expect(move.segment(cellCenter(lower), cellCenter(shelf))).toBe(false);
  expect(move.segment(cellCenter(lower), cellCenter(diagonal))).toBe(false);
  expect(move.segment(cellCenter(lower), cellCenter(side))).toBe(true);
  expect(move.jumpLanding(cellCenter(lower), lower, shelf)).toBeUndefined();
  expect(move.jumpLanding(beforeCliff, lower, shelf)).toEqual(cellCenter(shelf));
  expect(move.jumpLanding(beforeCliff, lower, diagonal)).toBeUndefined();

  const stairs = { outdoor: { [lower]: { id: 'wood-stairs', anchor: lower, rotation: 1 } } };
  const connected = createElevationMovement(elevation, stairs, () => true);
  expect(connected.segment(cellCenter(lower), cellCenter(shelf))).toBe(true);
  expect(connected.segment(cellCenter(shelf), cellCenter(lower))).toBe(true);
  expect(connected.jumpLanding(beforeCliff, lower, shelf)).toBeUndefined();
  const rotatedWrong = createElevationMovement(
    elevation,
    {
      outdoor: { [lower]: { id: 'wood-stairs', anchor: lower, rotation: 2 } },
    },
    () => true,
  );
  expect(rotatedWrong.segment(cellCenter(lower), cellCenter(shelf))).toBe(false);

  const waterStrip = {
    ...elevation,
    heightAt: (x: number, y: number) =>
      x > beforeCliff.x + 2 && x < beforeCliff.x + 6 ? null : elevation.heightAt(x, y),
  };
  expect(createElevationMovement(waterStrip, {}, () => true).jumpLanding(beforeCliff, lower, shelf)).toBeUndefined();
  const furnishing = (x: number, y: number) => cellAt({ x, y }) !== shelf;
  expect(createElevationMovement(elevation, stairs, furnishing).segment(cellCenter(lower), cellCenter(shelf))).toBe(
    false,
  );
});

test('existing neutral ramps and bridges never turn into paid jumps', () => {
  const bridge = id(2, 5);
  const points = [bridge, lower, shelf];
  const height = (cell: number) => (cell === shelf ? 1 : points.includes(cell) ? 0 : null);
  const connected = (a: number, b: number) =>
    ((a === bridge || a === shelf) && b === lower) || (a === lower && (b === bridge || b === shelf));
  const walk = createElevationMovement(
    {
      blueprint: {
        heightAt: height,
        canWalkEdge: connected,
        tileAt: (cell: number) => ({ surface: cell === bridge ? 'bridge' : 'ground' }),
      },
      heightAt: (x: number, y: number) => height(cellAt({ x, y })),
    },
    {},
    () => true,
  );
  for (const destination of [bridge, shelf]) {
    expect(walk.segment(cellCenter(lower), cellCenter(destination))).toBe(true);
    const edge: Point =
      destination === shelf ? beforeCliff : { ...beforeCliff, x: cellCenter(lower).x - CELL_W / 2 + 3 };
    expect(walk.jumpLanding(edge, lower, destination)).toBeUndefined();
  }
});
