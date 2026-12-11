import { expect, test } from '@playwright/test';

test('the app window settings tab switches night mode and remembers it', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await expect(page.locator('#appSettings')).toBeHidden();
  await page.evaluate(() => window.deckoTest.act('home'));
  await expect(page.locator('#appSettingsButton')).toBeVisible();
  await page.click('#appSettingsButton');
  await expect(page.locator('#appSettingsPanel')).toBeVisible();
  // Other villages are not reachable from the house settings.
  await expect(page.locator('#tab-worlds')).toHaveCount(0);
  // Update history is a plain list; checking for updates only exists in the packaged app.
  await page.click('#tab-update');
  await expect(page.locator('#changelog li').first()).toContainText('v1.0.2');
  await expect(page.locator('#updateTools')).toBeHidden();
  await page.click('#tab-general');
  await page.locator('#darkMode').check();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('the skill tree sits left of the settings and opens a centred list', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await expect(page.locator('#skillButton')).toBeVisible();
  const skill = (await page.locator('#skillButton').boundingBox())!;
  const gear = (await page.locator('#appSettingsButton').boundingBox())!;
  expect(skill.x + skill.width).toBeLessThanOrEqual(gear.x);
  await page.click('#skillButton');
  await expect(page.locator('#skillPanel')).toBeVisible();
  await expect(page.locator('#skillPanel')).toContainText('코인 더 빨리 쌓기');
  await expect(page.locator('#skillPanel')).toContainText('준비 중');
  await expect(page.locator('#skillClose')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#skillClose')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#skillPanel')).toBeHidden();
  await expect(page.locator('#skillButton')).toBeFocused();
});

test('Windows update actions remain available beside the offline changelog', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { value: 'Win32' });
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: {
        invoke(command: string) {
          if (command === 'update_check') return Promise.resolve({ state: 'ready', version: '1.0.2' });
          return Promise.reject(new Error('This test does not install updates.'));
        },
      },
    });
  });
  await page.goto('/?test&app');
  await page.waitForFunction(() => window.deckoTest);
  await page.evaluate(() => window.deckoTest.act('home'));
  await page.getByRole('button', { name: '설정', exact: true }).click();
  await page.getByRole('tab', { name: '업데이트 내역' }).click();
  await expect(page.locator('#updateTools')).toBeVisible();
  await expect(page.locator('#changelog li').first()).toContainText('v1.0.2');
  await page.getByRole('button', { name: '업데이트 확인' }).click();
  await expect(page.locator('#updateStatus')).toContainText('지금 설치할 수 있어요');
  await expect(page.locator('#updateApply')).toBeVisible();
});
