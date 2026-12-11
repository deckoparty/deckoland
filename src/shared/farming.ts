import { z } from 'zod';
import { CELL_H, CELL_W, cellAt, cellCenter } from './grid';
import { islandDay, islandNoon, islandSeason, type Season } from './seasons';

export const CROP_IDS = [
  'turnip',
  'strawberry',
  'pea',
  'tomato',
  'watermelon',
  'eggplant',
  'carrot',
  'pumpkin',
  'sweet-potato',
  'radish',
  'cabbage',
  'spinach',
] as const;
export type CropId = (typeof CROP_IDS)[number];
export interface CropDefinition {
  name: string;
  season: Season;
  days: number;
  price: number;
  color: number;
}
export const CROPS: Record<CropId, CropDefinition> = {
  turnip: { name: '순무', season: 'spring', days: 2, price: 3, color: 0xddb7a3 },
  strawberry: { name: '딸기', season: 'spring', days: 4, price: 6, color: 0xb95750 },
  pea: { name: '완두', season: 'spring', days: 3, price: 4, color: 0x8ca252 },
  tomato: { name: '토마토', season: 'summer', days: 3, price: 5, color: 0xc36151 },
  watermelon: { name: '수박', season: 'summer', days: 6, price: 8, color: 0x508359 },
  eggplant: { name: '가지', season: 'summer', days: 4, price: 5, color: 0x735a87 },
  carrot: { name: '당근', season: 'autumn', days: 2, price: 3, color: 0xd78b50 },
  pumpkin: { name: '호박', season: 'autumn', days: 5, price: 7, color: 0xce9957 },
  'sweet-potato': { name: '고구마', season: 'autumn', days: 4, price: 5, color: 0x9e656a },
  radish: { name: '무', season: 'winter', days: 2, price: 3, color: 0xe5dec0 },
  cabbage: { name: '배추', season: 'winter', days: 4, price: 5, color: 0x8caa68 },
  spinach: { name: '시금치', season: 'winter', days: 3, price: 4, color: 0x4b8258 },
};

export const isCropId = (value: unknown): value is CropId => typeof value === 'string' && Object.hasOwn(CROPS, value);
export const FARM_CAN_PRICE = 4;
export const FARM_SPRINKLER_PRICE = 28;
export const MAX_FARM_OBJECTS = 180;
const count = z.number().int().min(0).max(99);
const dayIndex = z.number().int().min(-1_000_000).max(10_000_000);
const cropSchema = z.object({
  id: z.enum(CROP_IDS),
  through: dayIndex,
  owner: z.number().int().min(0).max(5).optional(),
  growth: z.number().int().min(0).max(6),
  wet: dayIndex.optional(),
});
export type Crop = z.infer<typeof cropSchema>;
const cellKey = z
  .string()
  .regex(/^\d{1,4}$/)
  .refine((id) => String(cellAt(cellCenter(Number(id)))) === id);

export const farmGroundSchema = z
  .object({
    crops: z.record(cellKey, cropSchema),
    sprinklers: z.record(cellKey, z.object({ start: dayIndex, owner: z.number().int().min(0).max(5) })),
  })
  .refine(
    ({ crops, sprinklers }) =>
      Object.keys(crops).length + Object.keys(sprinklers).length <= MAX_FARM_OBJECTS &&
      Object.keys(crops).every((cell) => !Object.hasOwn(sprinklers, cell)),
  );
export type FarmGround = z.infer<typeof farmGroundSchema>;
const namedStock = z.partialRecord(z.enum(CROP_IDS), count);
export const farmPocketSchema = z.object({
  seeds: namedStock,
  produce: namedStock,
  can: z.boolean(),
  sprinklers: count,
});
export type FarmPocket = z.infer<typeof farmPocketSchema>;
export const emptyFarm = (): FarmGround => ({ crops: {}, sprinklers: {} });
export const emptyFarmPocket = (): FarmPocket => ({ seeds: {}, produce: {}, can: false, sprinklers: 0 });

export type FarmWeather = (day: number) => 'rain' | 'snow' | 'clear';
export const nativeFarmSeason = (day: number): Season => islandSeason(islandNoon(day).getTime());

/** Geometric neighbors preserve the western and northern ID seams. */
export function sprinklerNeighbors(index: number): number[] {
  if (index < 0 || cellAt(cellCenter(index)) !== index) return [];
  const p = cellCenter(index);
  const neighbors: number[] = [];
  for (const x of [-1, 0, 1]) {
    for (const y of [-1, 0, 1]) {
      if (!x && !y) continue;
      const cell = cellAt({ x: p.x + x * CELL_W, y: p.y + y * CELL_H });
      if (cell >= 0) neighbors.push(cell);
    }
  }
  return neighbors;
}

export function irrigated(farm: FarmGround, index: number, day: number): boolean {
  return sprinklerNeighbors(index).some((cell) => {
    const sprinkler = farm.sprinklers[cell];
    return sprinkler && sprinkler.start <= day;
  });
}

export interface FarmStatus {
  growth: number;
  days: number;
  ready: boolean;
  dormant: boolean;
  watered: boolean;
}

export function farmStatus(
  farm: FarmGround,
  index: number,
  now: number,
  weather: FarmWeather,
  season = nativeFarmSeason,
): FarmStatus | undefined {
  const crop = farm.crops[index];
  if (!crop) return;
  const day = islandDay(now);
  const { days, season: wanted } = CROPS[crop.id];
  let growth = crop.growth;
  const watered = (d: number) => crop.wet === d || weather(d) === 'rain' || irrigated(farm, index, d);
  if (growth < days && day > crop.through) {
    // Only canonical weather and installed equipment can accrue during offline play.
    // Rain-bearing seasons or an installed sprinkler always produce a bounded maturity window;
    // winter without a sprinkler has only an explicitly recorded manual wet day.
    const activeSprinkler = sprinklerNeighbors(index).some((cell) => !!farm.sprinklers[cell]);
    if (wanted === 'winter' && !activeSprinkler) {
      if (crop.wet !== undefined && crop.wet >= crop.through && crop.wet < day && season(crop.wet) === wanted) growth++;
    } else {
      // The day cap applies to work examined per read, not to crop age. Check the entire
      // latest four game years if a save slept longer, while retaining all credited care.
      const earliest = Math.max(crop.through, day - 448);
      if (crop.wet !== undefined && crop.wet >= crop.through && crop.wet < earliest && season(crop.wet) === wanted)
        growth++;
      for (let d = earliest; d < day && growth < days; d++) {
        if (season(d) === wanted && watered(d)) growth++;
      }
    }
  }
  return {
    growth: Math.min(days, growth),
    days,
    ready: growth >= days,
    dormant: season(day) !== wanted,
    watered: watered(day),
  };
}

export function stampCrop(farm: FarmGround, index: number, now: number, weather: FarmWeather, wet = false): void {
  const crop = farm.crops[index];
  const progress = farmStatus(farm, index, now, weather);
  if (!crop || !progress) return;
  const day = islandDay(now);
  farm.crops[index] = {
    id: crop.id,
    owner: crop.owner,
    through: Math.max(day, crop.through),
    growth: progress.growth,
    ...(wet || crop.wet === day ? { wet: day } : {}),
  };
}
