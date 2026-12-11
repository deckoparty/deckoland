import { expect, test } from '@playwright/test';

test('rods point into the river on opposite banks, with a clear float on either side', async ({ page }, info) => {
  await page.goto('/?test');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('[data-tool="rod"]').click();

  for (const [stand, water, direction] of [
    [{ x: 750, y: 700 }, { x: 795, y: 700 }, 'east'],
    [{ x: 1010, y: 700 }, { x: 963, y: 700 }, 'west'],
  ] as const) {
    // Set up by walking along the real collision route; casting and reeling
    // below use the same actual mouse and action button as a player.
    await page.evaluate((stand) => {
      window.deckoTest.go(stand);
    }, stand);
    await page.waitForFunction(
      (stand) => {
        const { p, route } = window.deckoTest.get();
        return route === 0 && Math.hypot(p.x - stand.x, p.y - stand.y) < 5;
      },
      stand,
      { timeout: 25_000 },
    );
    const onScreen = await page.evaluate((q) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (q.x - cam!.x) * scale, y: (q.y - cam!.y) * scale };
    }, water);
    await page.mouse.click(onScreen.x, onScreen.y);
    await expect
      .poll(async () => {
        const line = await page.evaluate(() => window.deckoTest.get().fishing);
        return line ? Math.hypot(line.x - water.x, line.y - water.y) : Infinity;
      })
      .toBeLessThan(8);
    await page.screenshot({ path: info.outputPath(`river-${direction}-cast.png`) });
    await expect(page.locator('#go')).toHaveClass(/bite/, { timeout: 10_000 });
    await page.screenshot({ path: info.outputPath(`river-${direction}-bite.png`) });
    await page.locator('#go').click();
    await expect.poll(() => page.evaluate(() => window.deckoTest.get().fish)).toBe(direction === 'east' ? 1 : 2);
  }
});
