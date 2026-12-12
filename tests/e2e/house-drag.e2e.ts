import { expect, type Page, test } from '@playwright/test';
import { openLegacyAppHome } from './app-window';

async function chair(page: Page) {
  await page.waitForFunction(() => window.deckoTest?.houseDecko()?.x && window.deckoTest?.houseDecko()?.y);
  return page.evaluate(() => window.deckoTest.houseDecko()!);
}

async function openSoloHouse(page: Page) {
  await page.setViewportSize({ width: 400, height: 640 });
  await openLegacyAppHome(page);
}

test('the chair Decko reacts to a pat and only casts a shadow when lifted', async ({ page }, info) => {
  await openSoloHouse(page);
  const anchor = await chair(page);
  expect(anchor.shadow).toBe(false);
  await page.mouse.click(anchor.x, anchor.y);
  await expect.poll(() => page.evaluate(() => window.deckoTest.houseDecko()?.reaction)).toBe('♥');
  const around = await chair(page);
  await page.mouse.move(around.x, around.y);
  await page.mouse.down();
  await page.mouse.move(around.x + 10, around.y + 12, { steps: 4 });
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.houseDecko()))
    .toMatchObject({
      held: true,
      shadow: true,
      reaction: '!',
    });
  await page.screenshot({ path: info.outputPath('house-decko-lifted.png') });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.houseDecko()))
    .toMatchObject({
      held: false,
      shadow: false,
    });
  await expect(page.locator('#note')).not.toContainText('산책');

  const start = await chair(page);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 100, start.y - 140, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('#note')).toContainText('산책은 데스크톱 앱에서 할 수 있어요');
});

test('app settings rename the local Decko without removing any worlds', async ({ page }) => {
  await openSoloHouse(page);
  await page.locator('#appSettingsButton').click();
  const original = await page.evaluate(() => localStorage.getItem('deckoland-worlds'));
  await page.locator('#appName').fill('몽글이');
  await page.getByRole('button', { name: '바꾸기' }).click();
  await expect(page.locator('#appRenameStatus')).toHaveText('이름을 바꿨어요.');
  await page.locator('#appSettingsClose').click();
  await page.locator('#appSettingsButton').click();
  await expect(page.locator('#appName')).toHaveValue('몽글이');
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBe(original);
});

test('shared residents can rename themselves in the house and receive the server acknowledgment', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app&intro');
  await page.locator('#arrival-new').click();
  await page.locator('#world-name').fill('이름 시험 마을');
  await page.locator('#arrival-name').fill('첫 이름');
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.getByRole('button', { name: '산책가기' })).toBeVisible();
  await page.locator('#appSettingsButton').click();
  await page.locator('#appName').fill('공유 몽글이');
  await page.getByRole('button', { name: '바꾸기' }).click();
  await expect(page.locator('#appRenameStatus')).toHaveText('이름을 바꿨어요.');
  await page.locator('#appSettingsClose').click();
  await page.locator('#appSettingsButton').click();
  await expect(page.locator('#appName')).toHaveValue('공유 몽글이');
});

test('the village menu title renames the village in place', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await openLegacyAppHome(page);
  await page.locator('#app-village').click();
  await page.locator('#menuToggle').click();
  await page.locator('#currentWorld').click();
  const field = page.getByRole('textbox', { name: '마을 이름', exact: true });
  await expect(field).toBeFocused();
  await field.fill('포근한 마을');
  await field.press('Enter');
  await expect(page.locator('#currentWorld')).toHaveText('포근한 마을');
});
