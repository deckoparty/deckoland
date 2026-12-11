import { expect, test } from '@playwright/test';

test('the app window replaces the slot bar with four shortcuts; the manual holds build mode, the dex and the camera', async ({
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
  await expect(page.locator('.app-grid:visible .app-icon')).toHaveCount(3);
  await page.locator('#tileCamera').click();
  const download = page.waitForEvent('download');
  await page.locator('#dockApps').click();
  await page.locator('#tileCamera').click();
  expect((await download).suggestedFilename()).toMatch(/^deckoland-.*\.png$/);
});

test('the manual holds the dex: badges for every species, caught ones lit', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await page.waitForTimeout(2000);
  await page.locator('#app-village').click();
  await page.locator('#dockApps').click();
  await page.locator('#tileDex').click();
  expect(await page.locator('#dexBadges .dex-badge').count()).toBeGreaterThanOrEqual(8);
  await expect(page.locator('#dexBadges .dex-badge[data-got="true"]')).toHaveCount(0);
  await expect(page.locator('#dexBadges')).not.toContainText('피라미');
});
