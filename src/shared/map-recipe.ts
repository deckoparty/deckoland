import { z } from 'zod';

export const TERRAIN_FAMILIES = ['inlet', 'waterfall', 'wetlands', 'peninsula'] as const;
export type TerrainFamily = (typeof TERRAIN_FAMILIES)[number];

// A missing recipe means the original island. An upgrade keeps a durable source tag.
const seed = z.string().regex(/^[0-9a-f]{32}$/);
export const mapRecipeSchema = z.discriminatedUnion('version', [
  z.object({ version: z.literal(1), seed }),
  z.object({
    version: z.literal(2),
    seed,
    grove: z.literal('coastal-palms').optional(),
    source: z.enum(['legacy', 'v1']).optional(),
  }),
  z.object({ version: z.literal(3), seed }),
  z.object({ version: z.literal(4), seed, family: z.enum(TERRAIN_FAMILIES).optional() }),
  z.object({ version: z.literal(5), seed, family: z.enum(TERRAIN_FAMILIES).optional() }),
  z.object({ version: z.literal(6), seed, family: z.enum(TERRAIN_FAMILIES).optional() }),
]);
export type MapRecipe = z.infer<typeof mapRecipeSchema>;
export const CURRENT_ISLAND_VERSION = 6;

type FinishedIsland = Exclude<MapRecipe, { version: 1 }>;

export function hasIslandFinish(recipe?: MapRecipe): recipe is FinishedIsland {
  return !!recipe && recipe.version !== 1;
}

export function upgradeMap(recipe?: MapRecipe): FinishedIsland {
  if (hasIslandFinish(recipe)) return recipe;
  return { version: 2, seed: recipe?.seed ?? '0'.repeat(32), source: recipe ? 'v1' : 'legacy' };
}

export function newMapRecipe(version: MapRecipe['version'] = 1): MapRecipe {
  const seed = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return version === 2 ? { version, seed, grove: 'coastal-palms' } : { version, seed };
}

export function seededRandom(seed: string, domain: string): () => number {
  let state = 2166136261;
  for (const char of `${domain}:${seed}`) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}
