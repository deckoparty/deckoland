import { z } from 'zod';
import type { Point } from './map';
import { legacyWalkable, type Walkable } from './walkable';

export const CAST_RANGE = 90;
export const CAST_FLIGHT = 490;
export const BITE_WAIT = 2450;
export const BITE_WINDOW = 2100;

export const FISH = {
  minnow: { name: '피라미', water: 'river', color: '#92aeb1', accent: '#e6c47a', size: 0.8, wait: 0, window: 220 },
  sweetfish: { name: '은어', water: 'river', color: '#9caa6b', accent: '#f8d57e', size: 0.93, wait: 260, window: 80 },
  trout: { name: '산천어', water: 'river', color: '#81aa97', accent: '#d56e57', size: 1.13, wait: 660, window: -180 },
  carp: { name: '붕어', water: 'pond', color: '#af8e59', accent: '#edcd94', size: 1.03, wait: 120, window: 180 },
  goldfish: { name: '금붕어', water: 'pond', color: '#df855b', accent: '#ffe0aa', size: 0.73, wait: 610, window: -100 },
  mackerel: { name: '고등어', water: 'sea', color: '#5b9b9e', accent: '#bad4c4', size: 1.04, wait: 190, window: 120 },
  bream: { name: '참돔', water: 'sea', color: '#cc897c', accent: '#f5bca2', size: 1.14, wait: 500, window: -100 },
  flounder: { name: '넙치', water: 'sea', color: '#9b7957', accent: '#d5b78a', size: 1.18, wait: 860, window: -240 },
} as const;

export type FishId = keyof typeof FISH;
export const FISH_IDS = Object.keys(FISH) as FishId[];
export const waterLabels = { river: '강', pond: '연못', sea: '바다' } as const;
const species = z.enum(FISH_IDS);
export const catchesSchema = z.partialRecord(species, z.number().int().min(0)).catch({});
export type Catches = z.infer<typeof catchesSchema>;
export const fishingSchema = z.object({
  x: z.number(),
  y: z.number(),
  biteAt: z.number(),
  until: z.number(),
  castAt: z.number().optional(),
  taps: z.number().int().min(1).max(2).optional(),
  species: species.optional(),
});
export type Fishing = z.infer<typeof fishingSchema>;

export function canCast(from: Point, to: Point, { clear, isWater }: Walkable = legacyWalkable): boolean {
  return (
    Number.isFinite(to.x) &&
    Number.isFinite(to.y) &&
    clear(from.x, from.y) &&
    isWater(to.x, to.y) &&
    Math.hypot(from.x - to.x, from.y - to.y) <= CAST_RANGE
  );
}

const pick = (seed: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  return (hash ^ (hash >>> 16)) >>> 0;
};

export function castLine(from: Point, to: Point, now: number, walking = legacyWalkable): Fishing | null {
  if (!canCast(from, to, walking)) return null;
  const water = walking.waterAt(to.x, to.y);
  const pool = FISH_IDS.filter((id) => FISH[id].water === water);
  const roll = pick(`${water}:${Math.round(to.x)}:${Math.round(to.y)}:${now}`);
  const species = pool[roll % pool.length] ?? 'minnow';
  const fish = FISH[species];
  const biteAt = now + BITE_WAIT + fish.wait + ((roll >>> 12) % 500);
  return {
    x: to.x,
    y: to.y,
    castAt: now,
    biteAt,
    until: biteAt + BITE_WINDOW + fish.window,
    species,
    taps: roll & 1 ? 2 : 1,
  };
}

export function fishingPhase(line: Fishing, now: number) {
  if (now > line.until) return 'gone';
  if (now >= line.biteAt) return 'bite';
  if (line.castAt !== undefined && now < line.castAt + CAST_FLIGHT) return 'cast';
  const toBite = line.biteAt - now;
  if (toBite >= 650 && toBite < 875) return 'nibble';
  if (line.taps === 2 && toBite >= 1250 && toBite < 1460) return 'nibble';
  return 'wait';
}

export function reelLine(from: Point, line: Fishing, now: number, walking?: Walkable): boolean {
  return canCast(from, line, walking) && fishingPhase(line, now) === 'bite';
}

export function collectFish(profile: { fish: number; catches: Catches }, line: Fishing): string {
  profile.fish++;
  if (!line.species) return '물고기를 잡았어요.';
  profile.catches[line.species] = (profile.catches[line.species] ?? 0) + 1;
  return `${FISH[line.species].name} 한 마리를 잡았어요!`;
}
