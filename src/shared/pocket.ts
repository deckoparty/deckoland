import { z } from 'zod';
import { farmPocketSchema } from './farming';
import { type Furniture, lifting, placing } from './furniture';
import { loadOutdoorStock } from './outdoor-catalog';
import { gatherKind, RESOURCE_GAIN } from './resources';

const count = z.number().int().min(0).max(99);

export const pocketSchema = z.object({
  seeds: count,
  saplings: count,
  benches: count,
  mats: count,
  flowers: count.default(6),
  fences: count.default(12),
  lanterns: count.default(4),
  mailboxes: count.default(1),
  hoes: count.default(0),
  rods: count.default(0),
  pathKits: count.default(0),
  axes: count.default(0),
  pickaxes: count.default(0),
  carts: count.default(0),
  chameleons: count.default(0),
  stone: count.default(0),
  wood: count.default(0),
  farm: farmPocketSchema.optional(),
  outdoor: z.unknown().transform(loadOutdoorStock).optional(),
});
export type Pocket = z.infer<typeof pocketSchema>;
export function starterPocket(purchaseOnly = false): Pocket {
  return purchaseOnly
    ? pocketSchema.parse({
        seeds: 12,
        saplings: 0,
        benches: 0,
        mats: 0,
        flowers: 0,
        fences: 0,
        lanterns: 0,
        mailboxes: 0,
      })
    : pocketSchema.parse({ seeds: 12, saplings: 6, benches: 3, mats: 3 });
}
/** Existing residents already had these controls before tools became shop goods. */
export function keepExistingTools(pocket: Pocket): Pocket {
  return {
    ...pocket,
    hoes: Math.max(1, pocket.hoes),
    rods: Math.max(1, pocket.rods),
    pathKits: Math.max(1, pocket.pathKits),
  };
}

type PocketCountKey = Exclude<keyof Pocket, 'farm' | 'outdoor'>;
const ITEM_KEY: Record<Furniture, PocketCountKey> = {
  bench: 'benches',
  mat: 'mats',
  flowers: 'flowers',
  fence: 'fences',
  lantern: 'lanterns',
  mailbox: 'mailboxes',
};

function itemCost(op: string): PocketCountKey | undefined {
  if (op === 'sow') return 'seeds';
  if (op === 'plant-tree') return 'saplings';
  const item = placing(op);
  return item && ITEM_KEY[item];
}

export function canSpend(pocket: Pocket, op: string): boolean {
  const resource = gatherKind(op);
  if (resource) return pocket[resource] + RESOURCE_GAIN[resource] <= 99;
  const key = itemCost(op);
  return !key || pocket[key] > 0;
}

/** Apply to the actor only, and only after the cell edit has actually succeeded. */
export function settlePocket(pocket: Pocket, op: string): void {
  const resource = gatherKind(op);
  if (resource) pocket[resource] += RESOURCE_GAIN[resource];
  const spend = itemCost(op);
  const item = lifting(op);
  const gain = op === 'reap' ? 'seeds' : op === 'pull-tree' ? 'saplings' : item && ITEM_KEY[item];
  if (spend) pocket[spend] = Math.max(0, pocket[spend] - 1);
  if (gain) pocket[gain] = Math.min(99, pocket[gain] + (op === 'reap' ? 2 : 1));
}
