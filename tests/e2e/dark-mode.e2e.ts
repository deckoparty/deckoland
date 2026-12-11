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

test('the growth map separates directional focus from confirming a skill', async ({ page }) => {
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
  const coins = page.getByRole('button', { name: '코인 더 빨리 쌓기' });
  const farm = page.getByRole('button', { name: '농사 더 빠르게' });
  await expect(coins).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(farm).toBeFocused();
  await expect(coins).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#skillDetail')).toHaveText('코인 더 빨리 쌓기');
  await page.keyboard.press('Enter');
  await expect(farm).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#skillDetail')).toHaveText('농사 더 빠르게');
  await page.keyboard.press('e');
  await expect(page.locator('#skillPanel')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().autoWorking)).toBe(true);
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

test('the growth map fits phone portrait and landscape and its game glyphs respond to touch', async ({
  browser,
  baseURL,
}, info) => {
  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    const page = await phone.newPage();
    await page.goto('/?test&app');
    await page.waitForFunction(() => window.deckoTest);
    await page.evaluate(() => window.deckoTest.act('home'));
    await page.getByRole('button', { name: '성장 지도' }).tap();
    const map = page.getByRole('dialog', { name: '성장 지도' });
    const measure = (wide: number, tall: number) =>
      expect
        .poll(() =>
          map.evaluate(
            (element, limits) => {
              const rect = element.getBoundingClientRect();
              return (
                rect.left >= 0 &&
                rect.top >= 0 &&
                rect.right <= limits.wide &&
                rect.bottom <= limits.tall &&
                element.scrollHeight <= element.clientHeight + 1
              );
            },
            { wide, tall },
          ),
        )
        .toBe(true);
    await measure(390, 844);
    await expect(map.locator('button[data-skill]')).toHaveCount(3);
    await expect(map.getByRole('button', { name: /구매|획득/ })).toHaveCount(0);
    await map.getByRole('button', { name: '속도 올리기' }).tap();
    await expect(map.locator('#skillDetail')).toHaveText('속도 올리기');
    await expect(map.getByRole('button', { name: '속도 올리기' })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath('skill-map-portrait.png') });

    await page.setViewportSize({ width: 844, height: 390 });
    await measure(844, 390);
    await map.getByRole('button', { name: '농사 더 빠르게' }).tap();
    await expect(map.locator('#skillDetail')).toHaveText('농사 더 빠르게');
    await page.screenshot({ path: info.outputPath('skill-map-landscape.png') });
    await map.getByRole('button', { name: '성장 지도 닫기' }).tap();
    await expect(map).toBeHidden();
    await expect(page.getByRole('button', { name: '성장 지도' })).toBeFocused();
  } finally {
    await phone.close();
  }
});
