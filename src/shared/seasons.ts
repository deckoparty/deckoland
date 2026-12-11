// One island calendar, independent of the visitor's device time zone.
export const KST = 'Asia/Seoul';
const OFFSET = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
export type SeasonSetting = 'auto' | Season;
export const SEASON_NAMES: Record<Season, string> = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };

export function validSeason(value: unknown): value is SeasonSetting {
  return value === 'auto' || SEASONS.some((season) => season === value);
}

export const islandDay = (now: number): number => Math.floor((now + OFFSET) / DAY_MS);
export const islandNoon = (day: number): Date => new Date((day + 0.5) * DAY_MS - OFFSET);
export const islandDate = (now: number): Date => new Date(now + OFFSET);
export const islandHour = (now: number): number => islandDate(now).getUTCHours();

export function islandSeason(now: number, setting: SeasonSetting = 'auto'): Season {
  if (setting !== 'auto' && validSeason(setting)) return setting;
  const month = islandDate(now).getUTCMonth() + 1;
  return month >= 3 && month <= 5
    ? 'spring'
    : month <= 8 && month >= 6
      ? 'summer'
      : month >= 9 && month <= 11
        ? 'autumn'
        : 'winter';
}
