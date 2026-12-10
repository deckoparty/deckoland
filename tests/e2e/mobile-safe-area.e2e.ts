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
  expect(box.x + box.width).toBeLessThanOrEqual(v.width - v.right);
  expect(box.y + box.height).toBeLessThanOrEqual(v.height - v.bottom);
}

test('mobile splash, waking island and open menus fill the viewport without crossing simulated notches @smoke', async ({
  page,
}, info) => {
  // Freeze the initial splash without delaying the document load event.
  const startupBundle = '**/index-*.js';
  await page.route(startupBundle, (route) => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/?test');
  const splash = page.locator('#loading');
  await expect(splash).toBeVisible();
  let style = await page.addStyleTag({ content: ':root {}' });
  const simulate = async (v: (typeof views)[number]) => {
    await page.setViewportSize({ width: v.width, height: v.height });
    // Desktop engines, including WebKit, don't expose native iPhone status/home
    // areas. Substitute asymmetrical values at the same boundary as env().
    await style.evaluate((tag, { top, right, bottom, left }) => {
      tag.textContent = `:root {--safe-top:${top}px;--safe-right:${right}px;--safe-bottom:${bottom}px;--safe-left:${left}px}`;
    }, v);
  };

  for (const view of views) {
    await simulate(view);
    expect(await splash.boundingBox()).toEqual({ x: 0, y: 0, width: view.width, height: view.height });
    await inside(page.locator('#loading .crossing-brand'), view);
    await inside(page.locator('#loading .crossing-mark'), view);
    await inside(page.locator('#loading [role=status]'), view);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(36, 72, 68)');
    await page.screenshot({ path: info.outputPath(`boot-${view.name}.png`) });
  }
  const vessel = page.locator('#loading .ferry');
  const wake = page.locator('#loading .wake');
  const transform = await vessel.evaluate((e) => getComputedStyle(e).transform);
  const progress = await wake.evaluate((e) => getComputedStyle(e).strokeDashoffset);
  await expect.poll(() => vessel.evaluate((e) => getComputedStyle(e).transform)).not.toBe(transform);
  await expect.poll(() => wake.evaluate((e) => getComputedStyle(e).strokeDashoffset)).not.toBe(progress);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(vessel).toHaveCSS('animation-name', 'none');
  await expect(wake).toHaveCSS('animation-name', 'none');
  await page.unroute(startupBundle);
  await page.reload();
  await expect(splash).toBeHidden();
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
    for (const selector of ['#forecastButton', '#menuToggle', '#joystick', '#toolBar']) {
      await inside(page.locator(selector), view);
    }
    await page.screenshot({ path: info.outputPath(`world-${view.name}.png`) });
    await page.locator('#menuToggle').tap();
    await inside(page.locator('#drawer'), view);
    await inside(page.locator('#closeModal'), view);
    await page.locator('#closeModal').tap();
    await expect(page.locator('#field canvas')).toBeFocused();
  }
});
