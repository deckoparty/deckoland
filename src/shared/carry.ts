// Durable village and player state carried over from a solo save. Live play state stays behind.

import { z } from 'zod';
import { catchesSchema } from './fishing';
import { groundSchema } from './gardening';
import { MAX_LEVEL, MAX_STAT, xpAt } from './growth';
import { pocketSchema } from './pocket';

const count = z.number().int().nonnegative();

export const carrySchema = z.object({
  ground: groundSchema,
  pocket: pocketSchema,
  coins: count,
  harvest: count,
  fruit: count,
  fish: count,
  catches: catchesSchema,
  bought: z.boolean(),
  potted: z.boolean(),
  accessory: z.string().max(20),
  roof: z.string().max(20),
  decor: z.string().max(20),
  xp: z.number().min(0).max(xpAt(MAX_LEVEL)),
  affection: z.number().min(0).max(MAX_STAT),
  hunger: z.number().min(0).max(MAX_STAT),
});

export type Carry = z.infer<typeof carrySchema>;
