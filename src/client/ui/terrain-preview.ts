// Little island pictures for the new-village picker, drawn from the same terrain the game will build.
import type { Point } from '../../shared/map';
import type { MapRecipe } from '../../shared/map-recipe';
import { createTerrain } from '../../shared/terrain';
import { A_TERRAIN_INK as ink } from '../render/a-surfaces';

// The island's outline fits inside these world bounds.
const WORLD = { x: -1900, y: -560, w: 3600, h: 2040 };

export function paintTerrainPreview(canvas: HTMLCanvasElement, recipe: MapRecipe): void {
  const { grid, elevation } = createTerrain(recipe);
  const c = canvas.getContext('2d');
  if (!c || !grid) return;
  const scale = Math.min((canvas.width - 10) / WORLD.w, (canvas.height - 10) / WORLD.h);
  const ox = (canvas.width - WORLD.w * scale) / 2 - WORLD.x * scale;
  const oy = (canvas.height - WORLD.h * scale) / 2 - WORLD.y * scale;
  const trace = (rings: readonly (readonly Point[])[]) => {
    c.beginPath();
    for (const ring of rings) {
      for (const [i, p] of ring.entries()) {
        const x = ox + p.x * scale;
        const y = oy + p.y * scale;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
    }
  };
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = ink.water;
  c.fillRect(0, 0, canvas.width, canvas.height);
  trace(grid.land.rings);
  c.fillStyle = ink.grass;
  c.fill('evenodd');
  c.save();
  c.clip('evenodd');
  if (elevation) {
    for (const [tier, color] of [
      [1, '#9cae75'],
      [2, '#bccb92'],
    ] as const) {
      trace(elevation.shelves[tier].rings);
      c.fillStyle = color;
      c.fill('evenodd');
    }
  }
  for (const [shape, color] of [
    [grid.beach, ink.sand],
    [grid.river, ink.water],
    [grid.pond, ink.water],
  ] as const) {
    trace(shape.rings);
    c.fillStyle = color;
    c.fill('evenodd');
  }
  c.restore();
}
