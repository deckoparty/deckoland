import { z } from 'zod';

// A missing recipe means the original island. Never reinterpret a saved version.
const seed = z.string().regex(/^[0-9a-f]{32}$/);
export const mapRecipeSchema = z.discriminatedUnion('version', [
  z.object({ version: z.literal(1), seed }),
  z.object({ version: z.literal(2), seed, grove: z.literal('coastal-palms').optional() }),
]);
export type MapRecipe = z.infer<typeof mapRecipeSchema>;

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
