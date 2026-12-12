import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { islandNoon } from '../../src/shared/seasons';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { pickPlace } from './map-input';

// Comparable scenes, not golden pixels. Keep the real onboarding, movement and input paths.
const island = TERRAIN_PRESETS.find((preset) => preset.recipe.family === 'inlet')!;
for (const [name, width, height, touch] of [
  ['desktop', 1280, 800, false],
  ['phone', 390, 844, true],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });

    test('first visit, home and walk to the plaza', async ({ page, browser }, info) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const press = (selector: string) => (touch ? page.locator(selector).tap() : page.locator(selector).click());
      const capture = (scene: string) =>
        page.screenshot({ path: info.outputPath(`${scene}.png`), animations: 'disabled' });
      const state = () =>
        page.evaluate(() => {
          const { map, p, route, netStatus, friends, coins, pocket, season, scale } = window.deckoTest.get();
          return { map, p, route, netStatus, friends: friends.length, coins, seeds: pocket.seeds, season, scale };
        });

      // Date stays fixed; requestAnimationFrame and the movement loop still run normally.
      const noon = islandNoon(0);
      await page.clock.setFixedTime(noon);
      await page.goto('/?test&title');
      await expect(page.locator('#title-start')).toBeFocused();
      await capture('01-title');
      await press('#title-start');
      await page.locator('#arrival-name').fill('하늬');
      await capture('02-decko');
      await press('#arrival-next');
      await page.getByRole('radio', { name: island.name, exact: true }).check();
      await expect(page.locator('#setup-caption')).toHaveText(island.name);
      await capture('03-island');
      await press('#world-submit');
      await expect(page.locator('#field canvas')).toBeFocused();
      await expect(page.locator('#actionLabel')).toHaveText('집에 들어가기');
      const start = await state();
      expect(start).toMatchObject({ netStatus: 'solo', map: island.recipe });
      await capture('04-village');
      await press('#go');
      await expect(page.locator('#focusRoom')).toBeVisible();
      await capture('05-home');
      await press('#focus');
      await press('#mapButton');
      await expect(page.locator('#fullMap')).toBeVisible();
      await capture('06-map');
      await pickPlace(page, 'plaza', touch);
      await page.waitForFunction(() => window.deckoTest.get().route > 0);
      await page.waitForFunction(() => {
        const { p, route } = window.deckoTest.get();
        const plaza = window.deckoTest.places.plaza!;
        return !route && Math.hypot(p.x - plaza.x, p.y - plaza.y) < 40;
      });
      await capture('07-plaza');
      const end = await state();
      const context = { browser: browser.version(), width, height, touch, noon, start, end, errors };
      await writeFile(info.outputPath('visit.json'), JSON.stringify(context, null, 2));
      expect(errors).toEqual([]);
    });
  });
}
