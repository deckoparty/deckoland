import { expect, test } from '@playwright/test';

test('the ferry waits for the village and restores the same ticket after a failed connection @smoke', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let start = () => {};
  const downloaded = new Promise<void>((resolve) => {
    start = resolve;
  });
  await page.route('**/index-*.js', async (route) => {
    await downloaded;
    await route.continue();
  });
  await page.goto('/?test&intro', { waitUntil: 'commit' });
  await expect(page.locator('#loading .crossing-mark')).toBeVisible();
  await expect(page.locator('#loading .ferry')).toHaveCSS('animation-name', 'none');
  await page.screenshot({ path: info.outputPath('splash.png') });
  start();
  const ticket = page.locator('#arrival');
  await expect(ticket).toBeVisible();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('.hud')).toBeHidden();
  await page.screenshot({ path: info.outputPath('title-phone.png') });

  let abort = () => {};
  const canAbort = new Promise<void>((resolve) => {
    abort = resolve;
  });
  // Intercept only the abandoned room, so the retry uses an actual unproxied socket.
  await page.evaluate(() => {
    const random = crypto.getRandomValues.bind(crypto);
    let first = true;
    crypto.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
      if (first && array instanceof Uint8Array && array.length === 16) {
        first = false;
        array.fill(221);
        return array;
      }
      return random(array);
    };
  });
  await page.routeWebSocket(`**/village?room=${'dd'.repeat(16)}`, async (ws) => {
    await canAbort;
    ws.close({ code: 1013, reason: 'test retry' });
  });
  await page.locator('#arrival-new').click();
  await page.locator('#world-name').fill('버드나무 마을');
  await page.locator('#arrival-name').fill('점박이');
  const action = page.locator('#world-submit');
  await action.click();
  await expect(page.locator('#crossing')).toBeVisible();
  await expect(page.locator('#crossing-destination')).toHaveText('버드나무 마을');
  await expect(action).toBeDisabled();
  await page.screenshot({ path: info.outputPath('crossing-phone.png') });
  await page.setViewportSize({ width: 320, height: 240 });
  await expect(page.locator('#crossing')).toBeInViewport({ ratio: 0.99 });
  abort();
  await expect(page.locator('#arrival-status')).toContainText('마을에 들어가지 못했어요');
  await expect(page.locator('#crossing')).toBeHidden();
  await expect(page.locator('#world-name')).toHaveValue('버드나무 마을');
  await expect(page.locator('#arrival-name')).toHaveValue('점박이');
  await expect(action).toBeFocused();
  await action.click();
  await expect(ticket).toBeHidden({ timeout: 12_000 });
  await expect(page.locator('#field canvas')).toBeFocused();
});

test('the bag shows its actual item art and roof changes update the house preview', async ({ page }, info) => {
  await page.goto('/?test');
  await expect(page.locator('#loading')).toBeHidden();
  await page.keyboard.press('q');
  const item = page.locator('button[data-tool=lantern] canvas');
  const signature = async (selector: string) =>
    page.locator(selector).evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await expect(item).toBeVisible();
  const blank = await item.evaluate((el: HTMLCanvasElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = el.width;
    canvas.height = el.height;
    return canvas.toDataURL();
  });
  expect(await signature('button[data-tool=lantern] canvas')).not.toEqual(blank);
  await page.screenshot({ path: info.outputPath('bag.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await page.locator('#menuToggle').click();
  await page.locator('#myDecko').click();
  await page.locator('#deckoStyleTab').click();
  const before = await signature('#housePreview');
  await page.locator('#roof').selectOption('coral');
  expect(await signature('#housePreview')).not.toEqual(before);
  await page.screenshot({ path: info.outputPath('wardrobe.png'), animations: 'disabled' });
});

test('the picker offers a new shared village after the first one is saved @smoke', async ({ page }) => {
  await page.goto('/?test&intro');
  for (const title of ['버드나무 마을', '노을 마을']) {
    await page.locator('#arrival-new').click();
    await page.locator('#world-name').fill(title);
    await page.locator('#arrival-name').fill('점박이');
    await page.locator('#world-submit').click();
    await expect(page.locator('#arrival')).toBeHidden();
    await page.getByRole('button', { name: '메뉴', exact: true }).click();
    await page.getByRole('button', { name: '월드 나가기', exact: true }).click();
    await expect(page.getByRole('button', { name: `${title} 내가 만든 월드` })).toBeVisible();
  }
  await expect(page.locator('#worlds-shared .world-row')).toHaveCount(2);
});
