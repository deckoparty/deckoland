import { expect, test } from '@playwright/test';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

for (const preset of TERRAIN_PRESETS) {
  test(`preview renders and saves the actual ${preset.recipe.family} recipe`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?test&title');
    await expect(page.locator('#title-start')).toBeFocused();
    await page.locator('#title-start').press('Enter');
    await page.locator('#arrival-name').fill('하늬');
    await page.locator('#arrival-next').click();
    await page.getByRole('radio', { name: preset.name, exact: true }).check();
    await expect(page.locator('#setup-caption')).toHaveText(preset.name);
    await page.screenshot({ path: info.outputPath(`arrival-v${preset.recipe.version}-${preset.recipe.family}.png`) });
    await page.locator('#world-submit').click();
    await expect(page.locator('#arrival')).toBeHidden();
    const recipe = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('deckoland-worlds') || '{}');
      const world = Object.values(data)[0] as { id: string };
      return JSON.parse(localStorage.getItem(`deckoland-solo-${world.id}`) || '{}').map;
    });
    expect(recipe).toEqual(preset.recipe);
  });
}
