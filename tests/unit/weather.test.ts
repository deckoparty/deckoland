import { describe, expect, test } from 'bun:test';
import { flakes, snowLayers } from '../../src/client/render/snowfall';
import { forecast, resolveSky } from '../../src/client/render/weather';

/** Fixed KST minute, independent of the machine's time zone. */
const at = (hour: number, minute = 0) => Date.UTC(2026, 5, 1, hour - 9, minute);

describe('auto sky', () => {
  test('follows the common island clock (KST) for the time of day', () => {
    expect(resolveSky(at(4, 59), {}).time).toBe('night');
    expect(resolveSky(at(5, 0), {}).time).toBe('dawn');
    expect(resolveSky(at(6, 59), {}).time).toBe('dawn');
    expect(resolveSky(at(7, 0), {}).time).toBe('morning');
    expect(resolveSky(at(10, 59), {}).time).toBe('morning');
    expect(resolveSky(at(11, 0), {}).time).toBe('day');
    expect(resolveSky(at(16, 59), {}).time).toBe('day');
    expect(resolveSky(at(17, 0), {}).time).toBe('evening');
    expect(resolveSky(at(19, 59), {}).time).toBe('evening');
    expect(resolveSky(at(20, 0), {}).time).toBe('night');
  });

  test('the seven-day forecast matches the automatic weather on each calendar day', () => {
    const days = forecast(at(10));
    expect(days).toHaveLength(7);
    for (const day of days) {
      expect(resolveSky(day.date.getTime()).weather).toBe(day.weather);
      const late = day.date.getTime() + (11 * 60 + 59) * 60_000;
      expect(resolveSky(late).weather).toBe(day.weather);
    }
    expect(forecast(at(10), 'snow').every((day) => day.weather === 'snow')).toBe(true);
  });

  test('season changes at KST midnight and does not force precipitation or a different clock', () => {
    const before = Date.UTC(2026, 10, 30, 14, 59);
    const winter = before + 60_000;
    expect(resolveSky(before).season).toBe('autumn');
    expect(resolveSky(winter, { weather: 'clear' })).toMatchObject({
      season: 'winter',
      weather: 'clear',
      time: 'night',
    });
    expect(resolveSky(Date.UTC(2027, 1, 28, 15, 0)).season).toBe('spring');
    expect(resolveSky(at(11), { season: 'winter', weather: 'clear' })).toMatchObject({
      season: 'winter',
      weather: 'clear',
      time: 'day',
    });
    expect(forecast(before).every((day) => resolveSky(day.date.getTime()).weather === day.weather)).toBe(true);
  });

  test('manual settings win over the automatic values', () => {
    expect(resolveSky(at(10, 0), { time: 'night', weather: 'snow' })).toEqual({
      time: 'night',
      weather: 'snow',
      season: 'summer',
    });
    expect(resolveSky(at(10, 0), { time: 'auto', weather: 'auto' }).time).toBe('morning');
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
