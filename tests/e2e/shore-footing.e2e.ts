import { expect, test } from '@playwright/test';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

test('walking stops below the painted bank and slides with both feet on the river path', async ({ page }, info) => {
  await page.goto('/?test&intro');
  await page.evaluate(
    (map) => {
      const id = map.seed;
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '물가' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map, time: 'day', weather: 'clear' }),
      );
    },
    { ...TERRAIN_PRESETS[0].recipe, version: 5 },
  ); // Known straight bank at x=858 in this save.
  await page.reload();
  await page.getByRole('button', { name: '물가', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  const walk = async (x: number, y: number) => {
    expect(await page.evaluate((goal) => window.deckoTest.go(goal), { x, y })).toBe(true);
    await page.waitForFunction(() => !window.deckoTest.get().route);
    return page.evaluate(() => window.deckoTest.get().p);
  };

  // Just below the lip at y=180, the nearest pathfinding node is on TOP.
  const below = await walk(535, 182);
  expect(Math.abs(below.x - 535)).toBeLessThan(8);
  expect(below.y).toBeGreaterThan(206);
  expect(below.y).toBeLessThan(216);
  await page.screenshot({ path: info.outputPath('below-bank.png') });

  await walk(805, 604);
  await page.keyboard.down('ArrowRight');
  try {
    await page.waitForFunction(() => window.deckoTest.avatar()?.contact);
    const p = await page.evaluate(() => window.deckoTest.get().p);
    expect(p.x).toBeCloseTo(858 - 28, 1);
    await page.screenshot({ path: info.outputPath('beside-river.png') });
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(() => window.deckoTest.get().p.y > 624);
    expect(await page.evaluate(() => window.deckoTest.get().p.x)).toBeLessThanOrEqual(830);
  } finally {
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('ArrowRight');
  }
});
