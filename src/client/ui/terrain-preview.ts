import type { MapRecipe } from '../../shared/map-recipe';
import { createTerrain, type Terrain } from '../../shared/terrain';
import { overviewFit, paintOverviewBridge, paintOverviewTerrain } from './overview-terrain';

const previews = new Map<string, Terrain>();

export function paintTerrainPreview(canvas: HTMLCanvasElement, recipe: MapRecipe, thumbnail = false): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  const { width, height } = canvas;
  const key = `${recipe.version}:${recipe.seed}`;
  let terrain = previews.get(key);
  if (!terrain) {
    if (previews.size >= 12) previews.delete(previews.keys().next().value!);
    terrain = createTerrain(recipe);
    previews.set(key, terrain);
  }
  const view = overviewFit(width, height);
  c.fillStyle = '#74adb0';
  c.fillRect(0, 0, width, height);
  paintOverviewTerrain(c, terrain, view, { bold: !thumbnail });
  paintOverviewBridge(c, view, !thumbnail);
}
