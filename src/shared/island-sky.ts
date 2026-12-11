import { islandCalendar, islandDay, islandNoon, type Season, type SeasonSetting } from './seasons';

const SEQUENCE = {
  spring: ['clear', 'rain', 'clear', 'clear', 'rain', 'clear'],
  summer: ['clear', 'rain', 'rain', 'clear', 'rain', 'clear'],
  autumn: ['clear', 'rain', 'clear', 'clear', 'clear', 'clear'],
  winter: ['clear', 'snow', 'clear', 'snow', 'clear', 'clear'],
} as const;
const TIMES = ['dawn', 'morning', 'day', 'evening', 'night', 'midnight'] as const;
const WEATHER = ['clear', 'rain', 'snow'] as const;

export type TimeOfDay = (typeof TIMES)[number];
export type WeatherKind = (typeof WEATHER)[number];
export type TimeSetting = 'auto' | TimeOfDay;
export type WeatherSetting = 'auto' | WeatherKind;

export const TIME_NAMES: Record<TimeOfDay, string> = {
  dawn: '새벽',
  morning: '아침',
  day: '정오',
  evening: '황혼',
  night: '밤',
  midnight: '심야',
};

export interface Sky {
  weather: WeatherKind;
  time: TimeOfDay;
  season: Season;
  calendar: ReturnType<typeof islandCalendar>;
}

const wrap = (n: number, m: number) => ((n % m) + m) % m;

function dayWeather(day: number, season: Season): WeatherKind {
  const sequence = SEQUENCE[season];
  return sequence[wrap(day * 7 + Math.floor(day / 5), sequence.length)]!;
}

export function forecast(now = Date.now(), weather: WeatherSetting = 'auto') {
  const today = islandDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const day = today + i;
    const date = islandNoon(day);
    const calendar = islandCalendar(date.getTime());
    return { calendar, date, weather: weather === 'auto' ? dayWeather(day, calendar.season) : weather };
  });
}

export function timeOfDay(hour: number): TimeOfDay {
  return hour < 4
    ? 'midnight'
    : hour < 7
      ? 'dawn'
      : hour < 11
        ? 'morning'
        : hour < 17
          ? 'day'
          : hour < 20
            ? 'evening'
            : 'night';
}

/** Canonical with no options. Overrides are for local preview, never gameplay. */
export function resolveSky(
  now = Date.now(),
  options: { time?: TimeSetting; weather?: WeatherSetting; season?: SeasonSetting } = {},
): Sky {
  const calendar = islandCalendar(now);
  const season = options.season && options.season !== 'auto' ? options.season : calendar.season;
  const time = TIMES.includes(options.time as TimeOfDay) ? (options.time as TimeOfDay) : timeOfDay(calendar.hour);
  const weather = WEATHER.includes(options.weather as WeatherKind)
    ? (options.weather as WeatherKind)
    : dayWeather(calendar.dayIndex, calendar.season);
  return { weather, time, season, calendar };
}
