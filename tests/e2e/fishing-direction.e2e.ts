import { expect, test } from '@playwright/test';

test('rods point into the river on opposite banks, with a clear float on either side', async ({ page }, info) => {
  await page.goto('/?test');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('[data-tool="rod"]').click();

  for (const [stand, water, direction] of [
    [{ x: 750, y: 700 }, { x: 795, y: 700 }, 'east'],
    [{ x: 1010, y: 700 }, { x: 963, y: 700 }, 'west'],
  ] as const) {
    // Follow the real collision route. The two bridge waypoints deliberately
    // use the same proven walking lane as the shared-world bridge test.
    const route = direction === 'west' ? [{ x: 790, y: 486 }, { x: 1073, y: 486 }, stand] : [stand];
    for (const step of route) {
      expect(await page.evaluate((goal) => window.deckoTest.go(goal), step)).toBe(true);
      await page.waitForFunction(
        (goal) => {
          const { p, route } = window.deckoTest.get();
          return route === 0 && Math.hypot(p.x - goal.x, p.y - goal.y) < 5;
        },
        step,
        { timeout: 20_000 },
      );
    }
    // Settle the travel lead before turning a world coordinate into a click.
    await page.evaluate(async () => {
      let still = 0;
      let previous = window.deckoTest.get().cam!;
      while (still < 4) {
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
        const current = window.deckoTest.get().cam!;
        still = Math.hypot(current.x - previous.x, current.y - previous.y) < 0.16 ? still + 1 : 0;
        previous = current;
      }
    });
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
