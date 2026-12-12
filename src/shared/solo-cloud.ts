import { z } from 'zod';
import { WORLD_TITLE_MAX_LENGTH } from './content';
import { FISH_IDS } from './fishing';
import { groundSchema } from './gardening';
import { HOME_STYLES } from './house-style';
import { mapRecipeSchema } from './map-recipe';
import { pocketSchema } from './pocket';

const count = z.number().int().nonnegative();
const style = z.string().max(32);

// An allow-list on both sides: no chat, credentials, local settings, current
// fishing attempt or unknown legacy fields travel with an island.
export const cloudProfile = z.object({
  name: z.string().max(64),
  map: mapRecipeSchema.optional(),
  kind: style,
  color: style,
  accessory: style,
  roof: style,
  decor: style,
  homeStyle: z.enum(HOME_STYLES).optional(),
  coins: count,
  harvest: count,
  fruit: count,
  fish: count,
  career: z.number().nonnegative().optional(),
  xp: z.number().nonnegative(),
  affection: z.number().min(0).max(100),
  hunger: z.number().min(0).max(100),
  growthAt: z.number().nonnegative(),
  potted: z.boolean(),
  bought: z.boolean(),
  catches: z.partialRecord(z.enum(FISH_IDS), count),
  ground: groundSchema,
  pocket: pocketSchema,
});

const address = z.object({ id: z.string().regex(/^[a-f0-9]{32}$/) });
export const cloudSave = address.extend({
  title: z.string().trim().min(1).max(WORLD_TITLE_MAX_LENGTH),
  revision: count,
  data: cloudProfile,
});
export type CloudSave = z.infer<typeof cloudSave>;
export const soloRequest = z.discriminatedUnion('op', [
  address.extend({ op: z.literal('read') }),
  cloudSave.extend({ op: z.literal('save') }),
]);
