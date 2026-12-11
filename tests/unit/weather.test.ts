import { describe, expect, test } from 'bun:test';
import { flakes, snowLayers } from '../../src/client/render/snowfall';
import { forecast, resolveSky } from '../../src/shared/island-sky';
import { ISLAND_DAY_MS, ISLAND_EPOCH_MS, islandCalendar, islandDayStart, SEASON_DAYS } from '../../src/shared/seasons';

const at = (hour: number, minute = 0, day = 0) =>
  islandDayStart(day) + Math.ceil(((hour * 60 + minute) * ISLAND_DAY_MS) / 1440);

describe('village clock and weather', () => {
  test('advances one day in 130 real minutes with six distinct phases', () => {
    expect(islandCalendar(ISLAND_EPOCH_MS)).toMatchObject({ day: 1, season: 'spring', year: 1, hour: 0 });
    expect(at(0, 0, 1) - at(0)).toBe(130 * 60 * 1000);
    for (const [hour, before, after] of [
      [0, 'night', 'midnight'],
      [4, 'midnight', 'dawn'],
      [7, 'dawn', 'morning'],
      [11, 'morning', 'day'],
      [17, 'day', 'evening'],
      [20, 'evening', 'night'],
    ] as const) {
      expect(resolveSky(at(hour) - 1).time).toBe(before);
      expect(resolveSky(at(hour)).time).toBe(after);
    }
    expect(resolveSky(at(8, 25)).calendar).toMatchObject({ hour: 8, minute: 25 });
    // Returning at the same real time tomorrow does not repeat the same village hour.
    expect(islandCalendar(at(8) + 24 * 60 * 60 * 1000).hour).not.toBe(8);
  });

  test('dates and years roll over after 28 days per season', () => {
    expect(islandCalendar(at(0, 0, SEASON_DAYS) - 1)).toMatchObject({ day: 28, season: 'spring', year: 1 });
    expect(islandCalendar(at(0, 0, SEASON_DAYS))).toMatchObject({ day: 1, season: 'summer', year: 1 });
    expect(islandCalendar(at(0, 0, 4 * SEASON_DAYS))).toMatchObject({ day: 1, season: 'spring', year: 2 });
  });

  test('each date gets one canonical weather and the forecast survives a season boundary', () => {
    const days = forecast(at(19, 59, 3 * SEASON_DAYS - 2));
    expect(days).toHaveLength(7);
    expect(days[2]?.calendar).toMatchObject({ day: 1, season: 'winter' });
    for (const { calendar, weather } of days) {
      expect(resolveSky(islandDayStart(calendar.dayIndex)).weather).toBe(weather);
      expect(resolveSky(islandDayStart(calendar.dayIndex + 1) - 1).weather).toBe(weather);
      if (calendar.season === 'winter') expect(weather).not.toBe('rain');
    }
  });

  test('solo previews never rewrite canonical dates or wet days', () => {
    const now = at(10);
    const sky = resolveSky(now);
    expect(resolveSky(now, { time: 'midnight', weather: 'snow', season: 'winter' })).toMatchObject({
      time: 'midnight',
      weather: 'snow',
      season: 'winter',
      calendar: sky.calendar,
    });
    expect(resolveSky(now, { season: 'winter' }).weather).toBe(sky.weather);
    expect(forecast(now, 'snow').every((day) => day.weather === 'snow')).toBe(true);
  });
});

test('falling flakes retain world position across the camera and drift independently between frames', () => {
  const view = { x: -310, y: 172, zoom: 1.2, width: 1024, height: 700 };
  const sample = (i: number, v: typeof view, t: number) => {
    const result: Array<{ x: number; y: number; r: number }> = [];
    flakes(i, v, t, (x, y, r) => result.push({ x, y, r }));
    return result;
  };
  for (const [i, layer] of snowLayers.entries()) {
    const at = sample(i, view, 193.25);
    const middle = at.find(({ x, y }) => x > 220 && x < 810 && y > 180 && y < 520)!;
    const moved = sample(i, { ...view, x: view.x + 70, y: view.y - 37 }, 193.25);
    expect(
      moved.some(
        ({ x, y, r }) =>
          Math.abs(x - middle.x + 70 * view.zoom * layer.depth) < 1e-7 &&
          Math.abs(y - middle.y - 37 * view.zoom * layer.depth) < 1e-7 &&
          r === middle.r,
      ),
    ).toBe(true);
    const later = sample(i, view, 194.25);
    expect(later.some(({ y, r }) => r === middle.r && Math.abs(y - middle.y - layer.fall * view.zoom) < 1e-7)).toBe(
      true,
    );
    expect(sample(i, { ...view, width: 5600, height: 3100 }, 194.25).length).toBeLessThanOrEqual(142);
  }
});
