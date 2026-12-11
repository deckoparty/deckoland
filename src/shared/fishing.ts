import { z } from 'zod';
import { resolveSky, type Sky, type TimeOfDay, type WeatherKind } from './island-sky';
import type { Point } from './map';
import { villageMap } from './village';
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
  catfish: { name: '메기', water: 'pond', color: '#796f94', accent: '#f0bd9d', size: 1.18, wait: 420, window: 60 },
  perch: { name: '퍼치', water: 'pond', color: '#8f9b55', accent: '#efb35e', size: 0.91, wait: 310, window: 120 },
  bass: { name: '배스', water: 'river', color: '#597b6e', accent: '#c6d786', size: 1.12, wait: 480, window: -80 },
  pike: {
    name: '강꼬치고기',
    water: 'river',
    color: '#8b9870',
    accent: '#f1d59c',
    size: 1.28,
    wait: 780,
    window: -170,
  },
  clownfish: {
    name: '흰동가리',
    water: 'sea',
    color: '#f5824b',
    accent: '#fff3d5',
    size: 0.88,
    wait: 320,
    window: 210,
  },
  tuna: { name: '참다랑어', water: 'sea', color: '#58819f', accent: '#f5cc83', size: 1.3, wait: 690, window: 20 },
  marlin: { name: '청새치', water: 'sea', color: '#5172aa', accent: '#a5d8e4', size: 1.5, wait: 930, window: -130 },
  shark: { name: '상어', water: 'sea', color: '#667fa1', accent: '#d5e5eb', size: 1.55, wait: 1100, window: -180 },
  whale: { name: '고래', water: 'sea', color: '#5f84b6', accent: '#aee0e6', size: 1.7, wait: 1260, window: 140 },
} as const;

export type FishId = keyof typeof FISH;
export const FISH_IDS = Object.keys(FISH) as FishId[];
export const waterLabels = { river: '강', pond: '연못', sea: '바다' } as const;
const species = z.enum(FISH_IDS);
// Keep valid established records if a newer client or a damaged save has an
// unrecognized key. A single bad entry must not discard the whole collection.
const catchCounts = z.record(z.string(), z.unknown()).catch({});
export const catchesSchema = catchCounts.transform((raw): Partial<Record<FishId, number>> => {
  const kept: Partial<Record<FishId, number>> = {};
  for (const id of FISH_IDS) {
    const count = raw[id];
    if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) kept[id] = count;
  }
  return kept;
});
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
  // Weighted sampling uses the high bits; finish the hash so nearby cast
  // timestamps do not stay in one stretch of the weighted table.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
};

export type WaterKind = keyof typeof waterLabels;
export type FishZone = 'shallows' | 'open-shore' | 'pond-edge' | 'pond-center' | 'upstream' | 'downstream';
type FishingSky = Pick<Sky, 'time' | 'weather'>;
type FishPreference = {
  base: number;
  zone?: Partial<Record<FishZone, number>>;
  time?: Partial<Record<TimeOfDay, number>>;
  weather?: Partial<Record<WeatherKind, number>>;
};
const preferences: Record<FishId, FishPreference> = {
  minnow: { base: 24, zone: { downstream: 1.4 }, time: { morning: 1.3, night: 0.7 } },
  sweetfish: { base: 23, zone: { downstream: 1.55, upstream: 0.75 }, weather: { rain: 1.25 } },
  trout: { base: 21, zone: { upstream: 1.8, downstream: 0.7 }, weather: { snow: 1.6 } },
  carp: { base: 24, zone: { 'pond-edge': 1.45 }, time: { morning: 1.3 } },
  goldfish: { base: 18, zone: { 'pond-edge': 1.75 }, time: { day: 1.3 }, weather: { clear: 1.15 } },
  mackerel: { base: 20, zone: { 'open-shore': 1.35 }, time: { dawn: 1.3 } },
  bream: { base: 16, zone: { shallows: 1.4 }, time: { morning: 1.45 } },
  flounder: { base: 15, zone: { shallows: 1.5 }, time: { evening: 1.3 } },
  catfish: {
    base: 17,
    zone: { 'pond-center': 1.55, 'pond-edge': 0.85 },
    time: { night: 1.55, midnight: 1.75 },
    weather: { rain: 1.7 },
  },
  perch: { base: 20, zone: { 'pond-center': 1.45 }, time: { morning: 1.4 }, weather: { snow: 1.2 } },
  bass: { base: 16, zone: { downstream: 1.5 }, time: { evening: 1.5 }, weather: { rain: 1.2 } },
  pike: { base: 15, zone: { upstream: 1.45 }, time: { dawn: 1.45 }, weather: { snow: 1.3 } },
  clownfish: { base: 16, zone: { shallows: 2.0, 'open-shore': 0.55 }, time: { day: 1.35 }, weather: { clear: 1.35 } },
  tuna: { base: 12, zone: { shallows: 0.55, 'open-shore': 1.85 }, time: { morning: 1.4 }, weather: { rain: 1.3 } },
  marlin: { base: 10, zone: { shallows: 0.5, 'open-shore': 1.8 }, time: { day: 1.5 } },
  shark: {
    base: 8,
    zone: { shallows: 0.5, 'open-shore': 1.65 },
    time: { night: 1.55, midnight: 1.75 },
    weather: { rain: 1.35 },
  },
  whale: { base: 6, zone: { shallows: 0.45, 'open-shore': 1.7 }, time: { dawn: 1.65 }, weather: { snow: 1.4 } },
};

function crossesWaterBoundary(to: Point, water: WaterKind, walking: Walkable, radius: number): boolean {
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    if (walking.waterAt(to.x + Math.cos(angle) * radius, to.y + Math.sin(angle) * radius) !== water) return true;
  }
  return false;
}

export function fishHabitat(
  to: Point,
  walking: Walkable = legacyWalkable,
): { water: WaterKind; zone: FishZone } | null {
  const water = walking.waterAt(to.x, to.y);
  if (!water) return null;
  if (water === 'sea') return { water, zone: crossesWaterBoundary(to, water, walking, 34) ? 'shallows' : 'open-shore' };
  if (water === 'pond')
    return { water, zone: crossesWaterBoundary(to, water, walking, 25) ? 'pond-edge' : 'pond-center' };
  const { y, h } = villageMap.bounds;
  return { water, zone: to.y < y + h * 0.5 ? 'upstream' : 'downstream' };
}

export function fishWeights({ water, zone }: NonNullable<ReturnType<typeof fishHabitat>>, sky: FishingSky) {
  return FISH_IDS.filter((id) => FISH[id].water === water).map((id) => {
    const pref = preferences[id];
    const factor = (pref.zone?.[zone] ?? 1) * (pref.time?.[sky.time] ?? 1) * (pref.weather?.[sky.weather] ?? 1);
    return { id, weight: pref.base * Math.min(3.25, Math.max(0.32, factor)) };
  });
}

export function castLine(
  from: Point,
  to: Point,
  now: number,
  walking = legacyWalkable,
  sky: FishingSky = resolveSky(now),
): Fishing | null {
  if (!canCast(from, to, walking)) return null;
  const habitat = fishHabitat(to, walking);
  if (!habitat) return null;
  const entries = fishWeights(habitat, sky);
  const roll = pick(`${habitat.water}:${Math.round(to.x)}:${Math.round(to.y)}:${now}`);
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let target = (roll / 0x100000000) * total;
  let species: FishId | undefined;
  for (const entry of entries) {
    target -= entry.weight;
    if (target < 0) {
      species = entry.id;
      break;
    }
  }
  // No off-habitat fallback, even if the pool or geometry changes later.
  if (!species) return null;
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
