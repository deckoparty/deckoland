import { expect, test } from 'bun:test';
import { mapRecipeSchema } from '../../src/shared/map-recipe';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { createVariedIsland } from '../../src/shared/varied-island';

test('the six starting islands are valid recipes that build different land', () => {
  expect(TERRAIN_PRESETS).toHaveLength(6);
  const shapes = new Set<string>();
  for (const { seed, name } of TERRAIN_PRESETS) {
    expect(name.length).toBeGreaterThan(0);
    expect(mapRecipeSchema.safeParse({ version: 3, seed }).success).toBe(true);
    const { grid } = createVariedIsland(seed);
    expect(grid?.land.rings.length).toBeGreaterThan(0);
    shapes.add(JSON.stringify(grid!.land.rings[0]!.slice(0, 40)));
  }
  expect(shapes.size).toBe(6);
});
