import { expect, test } from '@playwright/test';

test('the app window replaces the slot bar with four shortcuts; the manual holds build mode and the camera', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await page.waitForTimeout(2000);
  await page.locator('#app-village').click();
  await expect(page.locator('#toolBar')).toBeHidden();
  await expect(page.locator('#appDock button')).toHaveCount(4);
  await page.locator('#dockTools').click();
  await expect(page.locator('#toolPick button')).toHaveCount(4);
  await page.locator('#toolPick [data-pick-tool="axe"]').click();
  await expect(page.locator('#toolPick')).toBeHidden();
  await page.locator('#dockBag').click();
  await expect(page.locator('#bagFish')).toBeAttached();
  await page.locator('#closeModal').click();
  await page.locator('#dockMap').click();
  await expect(page.locator('#fullMap')).toBeVisible();
  await page.locator('#closeModal').click();
  await page.locator('#dockApps').click();
  await expect(page.locator('#tileBuild')).toBeDisabled();
  await expect(page.locator('.app-grid:visible .app-icon')).toHaveCount(2);
  await page.locator('#tileCamera').click();
  const download = page.waitForEvent('download');
  await page.locator('#dockApps').click();
  await page.locator('#tileCamera').click();
  expect((await download).suggestedFilename()).toMatch(/^deckoland-.*\.png$/);
});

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
