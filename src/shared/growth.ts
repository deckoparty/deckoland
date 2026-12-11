// The Decko's growth: a level (1..999) fed by experience, plus two needs (affection and hunger).
// Pure and shared, so the server rules and the solo client agree. Nothing here trusts the client clock.
export const MAX_LEVEL = 999;
export const MAX_STAT = 100;

/** Total experience for level L is XP_UNIT * (L - 1)^1.5: quick early levels, a long road to 999. */
const XP_UNIT = 30;
/** Hunger drops one point every 15 minutes, affection one every 30. Both start comfortable. */
const HUNGER_DECAY_MS = 15 * 60_000;
const AFFECTION_DECAY_MS = 30 * 60_000;
/** A walk pays out for at most this long, so a forgotten overlay does not farm experience. */
export const WALK_CAP_MINUTES = 180;

export interface Growth {
  xp: number;
  affection: number;
  hunger: number;
  /** Last time the two needs were settled. */
  growthAt: number;
  /** When the current desktop walk began, or 0. */
  walkAt: number;
}

export const newGrowth = (): Growth => ({ xp: 0, affection: 50, hunger: 70, growthAt: 0, walkAt: 0 });

const num = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Repairs whatever was saved: missing or damaged values fall back to a fresh Decko. */
export function loadGrowth(raw: Partial<Record<keyof Growth, unknown>>): Growth {
  const base = newGrowth();
  return {
    xp: num(raw.xp, 0, 0, xpAt(MAX_LEVEL)),
    affection: num(raw.affection, base.affection, 0, MAX_STAT),
    hunger: num(raw.hunger, base.hunger, 0, MAX_STAT),
    growthAt: num(raw.growthAt, 0, 0, Number.MAX_SAFE_INTEGER),
    walkAt: num(raw.walkAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

/** Total experience needed to reach `level`. */
export const xpAt = (level: number): number => Math.ceil(XP_UNIT * (Math.max(1, level) - 1) ** 1.5);

export function levelFor(xp: number): number {
  let level = Math.min(MAX_LEVEL, Math.floor((Math.max(0, xp) / XP_UNIT) ** (2 / 3)) + 1);
  while (level < MAX_LEVEL && xp >= xpAt(level + 1)) level++;
  while (level > 1 && xp < xpAt(level)) level--;
  return level;
}

/** Level, progress into it, and how much it takes to reach the next one. */
export function levelProgress(xp: number): { level: number; into: number; need: number } {
  const level = levelFor(xp);
  if (level >= MAX_LEVEL) return { level, into: 1, need: 1 };
  return { level, into: xp - xpAt(level), need: xpAt(level + 1) - xpAt(level) };
}

/** Lets the two needs fall for the time that has passed. */
export function settleGrowth(g: Growth, now: number): void {
  if (!g.growthAt || now < g.growthAt) {
    g.growthAt = now;
    return;
  }
  const dt = now - g.growthAt;
  g.hunger = Math.max(0, g.hunger - dt / HUNGER_DECAY_MS);
  g.affection = Math.max(0, g.affection - dt / AFFECTION_DECAY_MS);
  g.growthAt = now;
}

/** A well fed, loved Decko learns faster: x0.5 when both needs are empty, up to x1.5 when full. */
export const careBonus = (g: Pick<Growth, 'hunger' | 'affection'>): number => 0.5 + (g.hunger + g.affection) / 200;

export type GrowthEvent = 'fish' | 'fruit' | 'harvest' | 'walk' | 'hut' | 'climb';

/** What each activity is worth: experience, hunger it fills, affection it adds (per unit). */
const WORTH: Record<GrowthEvent, { xp: number; hunger: number; affection: number }> = {
  fish: { xp: 14, hunger: 8, affection: 0 },
  fruit: { xp: 7, hunger: 10, affection: 0 },
  harvest: { xp: 9, hunger: 12, affection: 0 },
  walk: { xp: 5, hunger: 0, affection: 3 },
  // Escaping the snake hut (solo only): a hard chase, worth about four fish.
  hut: { xp: 60, hunger: 0, affection: 4 },
  // Reaching the top of the acorn tree (solo only): a few minutes of careful jumping.
  climb: { xp: 60, hunger: 0, affection: 4 },
};

export interface Gain {
  xp: number;
  levelUp: number | null;
}

/** Settles the needs, applies the activity, and returns the experience gained. `units` is minutes for a walk. */
export function award(g: Growth, event: GrowthEvent, now: number, units = 1): Gain {
  settleGrowth(g, now);
  const worth = WORTH[event];
  g.hunger = Math.min(MAX_STAT, g.hunger + worth.hunger * units);
  g.affection = Math.min(MAX_STAT, g.affection + worth.affection * units);
  const before = levelFor(g.xp);
  const xp = Math.max(1, Math.round(worth.xp * units * careBonus(g)));
  g.xp = Math.min(xpAt(MAX_LEVEL), g.xp + xp);
  const after = levelFor(g.xp);
  return { xp, levelUp: after > before ? after : null };
}

/** Starts a desktop walk. A walk that was never closed (the app quit) is simply replaced. */
export function beginWalk(g: Growth, now: number): void {
  settleGrowth(g, now);
  g.walkAt = now;
}

/** Ends the walk and pays by the time it actually lasted, as measured by the caller's clock. */
export function endWalk(g: Growth, now: number): (Gain & { minutes: number }) | null {
  if (!g.walkAt) return null;
  const minutes = Math.min(WALK_CAP_MINUTES, Math.floor(Math.max(0, now - g.walkAt) / 60_000));
  g.walkAt = 0;
  if (minutes < 1) return null;
  return { ...award(g, 'walk', now, minutes), minutes };
}

/** The needs as they are right now, without touching the stored values. */
export function viewGrowth(g: Growth, now: number): Growth {
  const copy = { ...g };
  settleGrowth(copy, now);
  return copy;
}

/** Eating raises hunger only; experience comes from growing and catching the food, not from eating it. */
export const FOOD_HUNGER = { fruit: 6, fish: 9, harvest: 8 } as const;
export type Food = keyof typeof FOOD_HUNGER;
export const isFood = (value: unknown): value is Food => typeof value === 'string' && Object.hasOwn(FOOD_HUNGER, value);

/** Returns how much hunger was filled; 0 when already full (the food is then not used up). */
export function eat(g: Growth, food: Food, now: number): number {
  settleGrowth(g, now);
  const before = g.hunger;
  g.hunger = Math.min(MAX_STAT, g.hunger + FOOD_HUNGER[food]);
  return g.hunger - before;
}
