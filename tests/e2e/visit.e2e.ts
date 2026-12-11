import { expect, test } from '@playwright/test';

test('other villages are reached from the village menu, not from inside the house', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await page.waitForTimeout(2500);
  await expect(page.locator('#appVisit')).toHaveCount(0);
  await page.locator('#app-village').click();
  await page.locator('#menuToggle').click();
  await page.getByRole('button', { name: '다른 마을 가기' }).click();
  await expect(page.locator('#arrival')).toBeVisible();
  await expect(page.locator('#arrival-code')).toBeVisible();
});
