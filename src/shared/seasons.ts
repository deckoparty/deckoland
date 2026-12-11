// This epoch is only a shared starting point. No real-world time zone or month
// participates in the village calendar. Keep the epoch and rates stable across releases.
export const ISLAND_EPOCH_MS = Date.UTC(2026, 11, 11, 0);
export const ISLAND_DAY_MS = 2 * 60 * 60 * 1000;
export const SEASON_DAYS = 28;

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
export type SeasonSetting = 'auto' | Season;
export const SEASON_NAMES: Record<Season, string> = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };

export function validSeason(value: unknown): value is SeasonSetting {
  return value === 'auto' || SEASONS.some((season) => season === value);
}

const wrap = (n: number, m: number) => ((n % m) + m) % m;

export const islandDay = (now: number): number => Math.floor((now - ISLAND_EPOCH_MS) / ISLAND_DAY_MS);
export const islandDayStart = (day: number): number => ISLAND_EPOCH_MS + day * ISLAND_DAY_MS;
export const islandNoon = (day: number): Date => new Date(islandDayStart(day) + ISLAND_DAY_MS / 2);

export function islandCalendar(now: number) {
  const dayIndex = islandDay(now);
  const seasonIndex = Math.floor(dayIndex / SEASON_DAYS);
  const minuteOfDay = Math.floor((wrap(now - ISLAND_EPOCH_MS, ISLAND_DAY_MS) * 1440) / ISLAND_DAY_MS);
  return {
    dayIndex,
    year: 1 + Math.floor(seasonIndex / SEASONS.length),
    day: 1 + wrap(dayIndex, SEASON_DAYS),
    season: SEASONS[wrap(seasonIndex, SEASONS.length)]!,
    hour: Math.floor(minuteOfDay / 60),
    minute: minuteOfDay % 60,
  };
}

export const islandHour = (now: number): number => islandCalendar(now).hour;

export function islandSeason(now: number, setting: SeasonSetting = 'auto'): Season {
  return setting !== 'auto' && validSeason(setting) ? setting : islandCalendar(now).season;
}
