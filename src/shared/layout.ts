import { createGarden, legacyGarden } from './gardening';
import type { MapRecipe } from './map-recipe';
import { createTerrain, legacyTerrain, withAIslandFinish } from './terrain';
import { createWalkable, legacyWalkable } from './walkable';

export const legacyLayout = {
  recipe: undefined as MapRecipe | undefined,
  terrain: legacyTerrain,
  walking: legacyWalkable,
  garden: legacyGarden,
};
export type Layout = typeof legacyLayout;

export function loadLayout(recipe?: MapRecipe, current?: Layout): Layout {
  if (!recipe) return legacyLayout;
  if (
    current?.recipe?.version === recipe.version &&
    current.recipe.seed === recipe.seed &&
    (recipe.version !== 2 ||
      (current.recipe.version === 2 &&
        current.recipe.grove === recipe.grove &&
        current.recipe.source === recipe.source)) &&
    ((recipe.version !== 4 && recipe.version !== 5) ||
      ((current.recipe.version === 4 || current.recipe.version === 5) && current.recipe.family === recipe.family))
  )
    return current;
  if (recipe.version === 2 && recipe.source) {
    const old = recipe.source === 'legacy' ? legacyLayout : loadLayout({ version: 1, seed: recipe.seed });
    // Keep the old walking geometry AND garden generation. Snapping these
    // contours to a new grid can submerge old paths or move natural trees.
    return { ...old, recipe, terrain: withAIslandFinish(old.terrain) };
  }
  const terrain = createTerrain(recipe);
  const walking = createWalkable(terrain);
  return { recipe, terrain, walking, garden: createGarden(walking, recipe) };
}
