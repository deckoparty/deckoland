import { expect, test } from '@playwright/test';

test('in the app window the action button floats above the house instead of the corner', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await page.waitForTimeout(2000);
  await page.locator('#app-village').click();
  const go = page.getByRole('button', { name: '집에 들어가기' });
  await expect(go).toBeVisible();
  const box = (await go.boundingBox())!;
  const door = await page.evaluate(() => window.deckoTest.places.home);
  expect(door).toBeTruthy();
  // It sits in the upper-middle of the village, well above the dock at the bottom.
  expect(box.y + box.height).toBeLessThan(500);
});
