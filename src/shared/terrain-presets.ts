import type { CURRENT_ISLAND_VERSION, MapRecipe } from './map-recipe';

type Preset = { name: string; recipe: Extract<MapRecipe, { version: typeof CURRENT_ISLAND_VERSION }> };

export const TERRAIN_PRESETS = [
  { name: '바닷물이 드는 섬', recipe: { version: 4, seed: '00000000000000000000000000a166dd', family: 'inlet' } },
  { name: '폭포가 흐르는 섬', recipe: { version: 4, seed: '000000000000000000000000003e52cf', family: 'waterfall' } },
  { name: '연못이 많은 섬', recipe: { version: 4, seed: '0000000000000000000000000149321e', family: 'wetlands' } },
  { name: '곶이 뻗은 섬', recipe: { version: 4, seed: '0000000000000000000000000027f371', family: 'peninsula' } },
] as const satisfies readonly Preset[];
