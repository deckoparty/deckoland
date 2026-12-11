import { expect, test } from '@playwright/test';

test('the app house has a button that opens the list for visiting other villages', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await page.waitForTimeout(2500);
  await page.locator('#appVisit').click();
  await expect(page.locator('#arrival')).toBeVisible();
  await expect(page.locator('#arrival-code')).toBeVisible();
});
