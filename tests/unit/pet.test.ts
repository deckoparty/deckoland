import { describe, expect, test } from 'bun:test';
import { eyeAngles, tongueOut } from '../../src/client/render/pet-art';
import { chameleonColor, mixColor, stepColor } from '../../src/shared/pet';

describe('baby chameleon', () => {
  test('colours mix channel by channel', () => {
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixColor('#123456', '#ffffff', 0)).toBe('#123456');
    expect(mixColor('#123456', '#ffffff', 2)).toBe('#ffffff');
  });

  test('weather wins over season, and the Decko body still shows through', () => {
    const body = '#df6351';
    const spring = chameleonColor(body, { weather: 'clear', season: 'spring' });
    const autumn = chameleonColor(body, { weather: 'clear', season: 'autumn' });
    const rain = chameleonColor(body, { weather: 'rain', season: 'spring' });
    const snow = chameleonColor(body, { weather: 'snow', season: 'autumn' });
    expect(new Set([spring, autumn, rain, snow]).size).toBe(4);
    expect(rain).toBe(chameleonColor(body, { weather: 'rain', season: 'winter' }));
    expect(chameleonColor('#557cca', { weather: 'clear', season: 'spring' })).not.toBe(spring);
  });

  test('the shown colour eases towards its target and settles', () => {
    let shown = '#000000';
    const target = '#ffffff';
    shown = stepColor(shown, target, 1 / 60);
    expect(shown).not.toBe('#000000');
    expect(shown).not.toBe(target);
    for (let i = 0; i < 180; i++) shown = stepColor(shown, target, 1 / 60);
    expect(shown).toBe(target);
  });

  test('the tongue flicks briefly and the eyes move independently', () => {
    const samples = Array.from({ length: 600 }, (_, i) => tongueOut(i / 60, 3));
    const out = samples.filter((v) => v > 0).length;
    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThan(samples.length * 0.2);
    const [a0, b0] = eyeAngles(0, 3);
    const [a1, b1] = eyeAngles(0.5, 3);
    expect(a1 - a0).not.toBeCloseTo(b1 - b0, 2);
  });
});
