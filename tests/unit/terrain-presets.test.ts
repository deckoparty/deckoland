import { expect, test } from 'bun:test';
import { mapRecipeSchema, TERRAIN_FAMILIES } from '../../src/shared/map-recipe';
import { createTerrain } from '../../src/shared/terrain';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

test('the land picker starts a new island in each distinct v6 geography', () => {
  expect(TERRAIN_PRESETS.map(({ recipe }) => recipe.family)).toEqual([...TERRAIN_FAMILIES]);
  const shapes = new Set<string>();
  for (const { recipe, name } of TERRAIN_PRESETS) {
    expect(name.length).toBeGreaterThan(0);
    expect(recipe.version).toBe(6);
    expect(mapRecipeSchema.parse(recipe)).toEqual(recipe);
    const { grid } = createTerrain(recipe);
    expect(grid?.land.rings.length).toBeGreaterThan(0);
    shapes.add(JSON.stringify(grid!.land.rings[0]!.slice(0, 40)));
  }
  expect(shapes.size).toBe(TERRAIN_FAMILIES.length);
});
