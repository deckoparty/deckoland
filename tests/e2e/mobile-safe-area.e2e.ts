import { expect, type Locator, test } from '@playwright/test';

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

const views = [
  { name: 'portrait', width: 390, height: 844, top: 47, right: 0, bottom: 34, left: 0 },
  { name: 'landscape', width: 844, height: 390, top: 0, right: 9, bottom: 21, left: 59 },
] as const;

async function inside(locator: Locator, v: (typeof views)[number]) {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(v.left);
  expect(box.y).toBeGreaterThanOrEqual(v.top);
  expect(box.x + box.width, `right edge of ${locator} in ${v.name}`).toBeLessThanOrEqual(v.width - v.right);
  expect(box.y + box.height).toBeLessThanOrEqual(v.height - v.bottom);
}

test('slow boot, title, animated crossing and mobile controls respect simulated notches @smoke', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Hold only the game bundle: the fallback must work without any game JavaScript.
  const startupBundle = '**/index-*.js';
  let resumeBoot = () => {};
  const boot = new Promise<void>((resolve) => {
    resumeBoot = resolve;
  });
  await page.route(startupBundle, async (route) => {
    await boot;
    await route.continue();
  });

  let style: Awaited<ReturnType<typeof page.addStyleTag>>;
  const simulate = async (v: (typeof views)[number]) => {
    await page.setViewportSize({ width: v.width, height: v.height });
    // Substitute asymmetrical values at the same boundary as env(safe-area-inset-*).
    await style.evaluate((tag, { top, right, bottom, left }) => {
      tag.textContent = `:root {--safe-top:${top}px;--safe-right:${right}px;--safe-bottom:${bottom}px;--safe-left:${left}px}`;
    }, v);
  };

  await page.goto('/?test&title', { waitUntil: 'commit' });
  const fallback = page.locator('#loading');
  await expect(fallback).toBeVisible();
  style = await page.addStyleTag({ content: ':root {}' });
  for (const view of views) {
    await simulate(view);
    expect(await fallback.boundingBox()).toEqual({ x: 0, y: 0, width: view.width, height: view.height });
    await inside(fallback.locator('[role=status]'), view);
    await expect(fallback.locator('.ferry')).toHaveCount(0);
    await expect(page.locator('.hud')).toBeHidden();
  }
  resumeBoot();
  const title = page.locator('#title');
  await expect(title).toBeVisible();
  await expect(fallback).toBeHidden();
  for (const view of views) {
    await simulate(view);
    expect(await title.boundingBox()).toEqual({ x: 0, y: 0, width: view.width, height: view.height });
    for (const selector of ['h1', '#title-start', '#title-worlds']) await inside(title.locator(selector), view);
  }

  // A room that never replies exposes the actual animated travel screen until the assertion is done.
  await page.routeWebSocket('**/village?room=*', () => {});
  await page.goto('/?test&intro');
  style = await page.addStyleTag({ content: ':root {}' });
  await page.locator('#arrival-new').tap();
  await page.locator('#world-name').fill('바람 마을');
  await page.locator('#arrival-name').fill('새싹');
  await page.locator('#world-submit').tap();
  const crossing = page.locator('#crossing');
  await expect(crossing).toBeVisible();
  for (const view of views) {
    await simulate(view);
    expect(await crossing.boundingBox()).toEqual({ x: 0, y: 0, width: view.width, height: view.height });
    for (const selector of ['.crossing-brand', '.crossing-mark', '[role=status]']) {
      await inside(crossing.locator(selector), view);
    }
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(36, 72, 68)');
    await page.screenshot({ path: info.outputPath(`crossing-${view.name}.png`) });
  }
  const vessel = crossing.locator('.ferry');
  const wake = crossing.locator('.wake');
  const transform = await vessel.evaluate((e) => getComputedStyle(e).transform);
  const progress = await wake.evaluate((e) => getComputedStyle(e).strokeDashoffset);
  await expect.poll(() => vessel.evaluate((e) => getComputedStyle(e).transform)).not.toBe(transform);
  await expect.poll(() => wake.evaluate((e) => getComputedStyle(e).strokeDashoffset)).not.toBe(progress);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(vessel).toHaveCSS('animation-name', 'none');
  await expect(wake).toHaveCSS('animation-name', 'none');

  await page.goto('/?test');
  await expect(fallback).toBeHidden();
  style = await page.addStyleTag({ content: ':root {}' });
  for (const view of views) {
    await simulate(view);
    await expect
      .poll(() => page.locator('#field canvas').boundingBox())
      .toEqual({
        x: 0,
        y: 0,
        width: view.width,
        height: view.height,
      });
    const touch = await page.context().newCDPSession(page);
    const x = view.left + 92,
      y = view.height * 0.59;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await expect(page.locator('#joystick')).toBeHidden();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 26, y }] });
    for (const selector of ['#forecastButton', '#menuToggle', '#joystick', '#mapButton', '#chatToggle']) {
      await inside(page.locator(selector), view);
    }
    await page.screenshot({ path: info.outputPath(`world-${view.name}.png`) });
    const pad = (await page.locator('#joystick').boundingBox())!;
    expect(pad.x + pad.width / 2).toBeCloseTo(x, 0);
    expect(pad.y + pad.height / 2).toBeCloseTo(y, 0);
    expect(await page.evaluate(() => window.deckoTest.get().route)).toBe(0);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await touch.detach();
    await expect(page.locator('#joystick')).toBeHidden();
    const tray = page.locator('#trayToggle');
    await inside(tray, view);
    await expect(page.locator('#toolTray button:visible')).toHaveCount(0);
    await tray.tap();
    await inside(page.locator('#toolTray'), view);
    await inside(page.locator('#bagButton'), view);
    await expect(page.locator('#miniMap')).toBeHidden();
    await expect(page.locator('#mapButton svg')).toBeVisible();
    await page.locator('#toolTray [data-tool="hoe"]').tap();
    await expect(tray).toHaveAccessibleName('도구함 (괭이)');
    await tray.tap();
    await page.locator('#toolTray [data-tool="hand"]').tap();
    await expect(tray).toHaveAccessibleName('도구함');
    await page.locator('#menuToggle').tap();
    await inside(page.locator('#drawer'), view);
    await inside(page.locator('#closeModal'), view);
    await page.locator('#closeModal').tap();
    await expect(page.locator('#field canvas')).toBeFocused();
  }
});
