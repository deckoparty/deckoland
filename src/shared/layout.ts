import { createGarden, legacyGarden } from './gardening';
import type { MapRecipe } from './map-recipe';
import { createTerrain, legacyTerrain } from './terrain';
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
    (recipe.version !== 2 || (current.recipe.version === 2 && current.recipe.grove === recipe.grove))
  )
    return current;
  const terrain = createTerrain(recipe);
  const walking = createWalkable(terrain);
  return { recipe, terrain, walking, garden: createGarden(walking, recipe) };
}
