// What a solo village hands over when it becomes a shared one: everything the player built and owns.
// The server re-checks every field, so a hand-made message can still only create a normal-looking village.

import { z } from 'zod';
import { catchesSchema } from './fishing';
import { groundSchema } from './gardening';
import { pocketSchema } from './pocket';

const whole = (max: number) => z.number().int().min(0).max(max);

export const carrySchema = z.object({
  ground: groundSchema,
  pocket: pocketSchema,
  coins: whole(99_999),
  harvest: whole(99_999),
  fruit: whole(99_999),
  fish: whole(99_999),
  catches: z.unknown().transform((raw) => catchesSchema.parse(raw)),
  bought: z.boolean(),
  potted: z.boolean(),
  accessory: z.string().max(20),
  roof: z.string().max(20),
  decor: z.string().max(20),
  xp: z.number().min(0).max(1e9),
  affection: z.number().min(0).max(100),
  hunger: z.number().min(0).max(100),
});

export type Carry = z.infer<typeof carrySchema>;
