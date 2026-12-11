// The same island forecast drives rendering and gameplay on both runtimes.
import { islandDay, islandHour, islandNoon, islandSeason, type Season, type SeasonSetting } from './seasons';

const SEQUENCE = {
  spring: ['clear', 'rain', 'clear', 'clear', 'rain', 'clear'],
  summer: ['clear', 'rain', 'rain', 'clear', 'rain', 'clear'],
  autumn: ['clear', 'rain', 'clear', 'clear', 'clear', 'clear'],
  winter: ['clear', 'snow', 'clear', 'snow', 'clear', 'clear'],
} as const;
const TIMES = ['dawn', 'morning', 'day', 'evening', 'night'] as const;
const WEATHER = ['clear', 'rain', 'snow'] as const;

export type TimeOfDay = (typeof TIMES)[number];
export type WeatherKind = (typeof WEATHER)[number];
export type TimeSetting = 'auto' | TimeOfDay;
export type WeatherSetting = 'auto' | WeatherKind;

export interface Sky {
  weather: WeatherKind;
  time: TimeOfDay;
  season: Season;
}

const wrap = (n: number, m: number) => ((n % m) + m) % m;

function dayWeather(day: number, season: Season): WeatherKind {
  const sequence = SEQUENCE[season];
  return sequence[wrap(day * 7 + Math.floor(day / 5), sequence.length)]!;
}

export function forecast(now = Date.now(), weather: WeatherSetting = 'auto', season: SeasonSetting = 'auto') {
  const today = islandDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const day = today + i;
    const date = islandNoon(day);
    return {
      date,
      weather: weather === 'auto' ? dayWeather(day, islandSeason(date.getTime(), season)) : weather,
    };
  });
}

/** The same KST clock drives the island's season, hour and daily weather. */
export function resolveSky(
  now = Date.now(),
  options: { time?: TimeSetting; weather?: WeatherSetting; season?: SeasonSetting } = {},
): Sky {
  const hour = islandHour(now);
  const season = islandSeason(now, options.season);
  const time = TIMES.includes(options.time as TimeOfDay)
    ? (options.time as TimeOfDay)
    : hour >= 5 && hour < 7
      ? 'dawn'
      : hour >= 7 && hour < 11
        ? 'morning'
        : hour >= 11 && hour < 17
          ? 'day'
          : hour >= 17 && hour < 20
            ? 'evening'
            : 'night';
  const weather = WEATHER.includes(options.weather as WeatherKind)
    ? (options.weather as WeatherKind)
    : dayWeather(islandDay(now), season);
  return { weather, time, season };
}
