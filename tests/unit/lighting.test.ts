import { expect, test } from 'bun:test';
import { inLightingPalette, type LightPalette, lightPalette } from '../../src/client/render/lighting';

const phases = ['midnight', 'dawn', 'morning', 'day', 'evening', 'night'] as const;
const middle = [2, 5.5, 9, 14, 18.5, 22];
const skySample = (p: LightPalette) => [...p.wash.flat(), ...p.glow.color, p.glow.x, p.glow.y, p.glow.size];

test('all six selected previews are stable and visually distinct at representative hours', () => {
  const displays = phases.map((phase, i) => {
    expect(inLightingPalette(phase)).toBe(true);
    const fixed = lightPalette(0, phase);
    expect(lightPalette(13, phase)).toEqual(fixed);
    expect(lightPalette(middle[i]!)).toEqual(fixed);
    return fixed;
  });
  expect(inLightingPalette('auto')).toBe(false);
  expect(new Set(displays.map((p) => JSON.stringify(skySample(p)))).size).toBe(6);
  expect(displays[0]!.wash[1][3]).toBeGreaterThan(displays[5]!.wash[1][3]);
  for (const p of displays) expect(Math.max(...p.wash.map((stop) => stop[3]))).toBeLessThan(0.66);
});

test('twilight blends continuously across exact calendar boundaries and wraps at midnight', () => {
  for (const start of [0, 4, 7, 11, 17, 20]) {
    const off = 1 / 600;
    const before = skySample(lightPalette(start - off));
    const edge = skySample(lightPalette(start));
    const after = skySample(lightPalette(start + off));
    expect(before).not.toEqual(after);
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(before[i]! - after[i]!)).toBeLessThan(2);
      expect(edge[i]).toBeGreaterThanOrEqual(Math.min(before[i]!, after[i]!) - 1e-9);
      expect(edge[i]).toBeLessThanOrEqual(Math.max(before[i]!, after[i]!) + 1e-9);
    }
  }
  expect(lightPalette(24)).toEqual(lightPalette(0));
  expect(lightPalette(-0.25)).toEqual(lightPalette(23.75));
});
