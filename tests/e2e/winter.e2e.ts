import { pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';
const title = '눈 덮인 해안';

async function openSavedIsland(page: Page, extra: Record<string, unknown> = {}) {
  const file = pathToFileURL('덱코랜드 - 플레이.html');
  file.search = '?test&intro';
  await page.clock.install({ time: new Date('2026-12-10T03:00:00Z') });
  await page.goto(file.href);
  await page.waitForFunction(() => document.getElementById('loading')!.hidden);
  await page.evaluate(
    ({ seed, title, extra }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [seed]: { id: seed, title, mode: 'solo' } }));
      localStorage.setItem(
        `deckoland-solo-${seed}`,
        JSON.stringify({
          name: '겨울 덱코',
          map: { version: 3, seed },
          weather: 'clear',
          time: 'day',
          season: 'winter',
          ...extra,
        }),
      );
    },
    { seed, title, extra },
  );
  await page.reload();
  await page.getByRole('button', { name: title, exact: true }).press('Enter');
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.locator('#stage')).toHaveAttribute('data-season', 'winter');
}

async function settings(page: Page, choices: { weather?: string; season?: string }) {
  await page.locator('#menuToggle').press('Enter');
  await page.locator('#settings').press('Enter');
  if (choices.weather) await page.locator(`#set-weather [value="${choices.weather}"]`).click();
  if (choices.season) await page.locator(`#set-season [value="${choices.season}"]`).click();
  await page.locator('#closeModal').press('Enter');
  await expect(page.locator('#drawer')).toBeHidden();
}

async function snowPixels(page: Page) {
  return page.locator('#weather').evaluate((canvas: HTMLCanvasElement) => {
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let particles = 0;
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! >= 110) particles++;
    return particles;
  });
}

test('winter ground, world-space snowfall and walking marks are independent of weather @smoke', async ({
  page,
}, info) => {
  await openSavedIsland(page);
  const date = page.locator('#seasonLabel');
  await expect(date).toHaveText(/^(봄|여름|가을|겨울) \d+일$/);
  const calendarDay = (await date.textContent())!;
  await expect(page.locator('#weatherIcon')).toHaveAttribute('data-wx', 'clear');
  const field = async () =>
    page.evaluate(() => {
      const { cam, scale } = window.deckoTest.get();
      const canvas = document.querySelector<HTMLCanvasElement>('#field canvas')!;
      const dpr = canvas.width / window.innerWidth;
      const x = Math.round((507 - cam!.x) * scale * dpr);
      const y = Math.round((510 - cam!.y) * scale * dpr);
      return [...canvas.getContext('2d')!.getImageData(x, y, 1, 1).data];
    });
  const geometry = async () =>
    page.evaluate(() =>
      [
        [448, 435],
        [448, 399],
        [510, 480],
        [572, 1206],
        [572, 1600],
      ].map(([x, y]) => window.deckoTest.clear(x!, y!)),
    );
  const before = await geometry();
  expect(before).toContain(true);
  expect(before).toContain(false);
  const winter = await field();
  expect(Math.min(...winter.slice(0, 3))).toBeGreaterThan(205);
  expect(await snowPixels(page)).toBe(0);

  await page.keyboard.down('ArrowRight');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().snowPrints)).toBeGreaterThanOrEqual(4);
  await page.keyboard.up('ArrowRight');
  await page.screenshot({ path: info.outputPath('clear-winter-footprints.png'), animations: 'disabled' });
  await page.clock.fastForward(8000);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().snowPrints)).toBe(0);

  await settings(page, { weather: 'snow' });
  await expect(page.locator('#weatherIcon')).toHaveAttribute('data-wx', 'snow');
  await expect.poll(() => snowPixels(page)).toBeGreaterThan(0);
  const camX = await page.evaluate(() => window.deckoTest.get().cam!.x);
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().cam!.x)).toBeGreaterThan(camX + 18);
  await page.keyboard.up('ArrowRight');
  await page.screenshot({ path: info.outputPath('winter-moving-snow.png'), animations: 'disabled' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => snowPixels(page)).toBe(0);

  await settings(page, { season: 'summer' });
  await expect(page.locator('#stage')).toHaveAttribute('data-season', 'summer');
  await expect(page.locator('#weatherIcon')).toHaveAttribute('data-wx', 'snow'); // Manual snowfall does not turn the ground into winter.
  await expect(date).toHaveText(calendarDay);
  expect(await geometry()).toEqual(before);
  await page.reload();
  await page.getByRole('button', { name: title, exact: true }).press('Enter');
  await expect(page.locator('#stage')).toHaveAttribute('data-season', 'summer');
  const meadow = await field();
  expect(meadow[1]! - meadow[2]!).toBeGreaterThan(20);
  expect(await page.evaluate(() => window.deckoTest.get().map)).toEqual({ version: 3, seed });
});

test('a phone-sized touch walk makes the same small winter trail without covering the controls', async ({
  browser,
}, info) => {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await openSavedIsland(page);
    const cdp = await context.newCDPSession(page);
    const pad = page.locator('#joystick');
    await expect(pad).toBeHidden();
    const x = 110;
    const y = 636;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 30, y }] });
    await expect(pad).toBeInViewport();
    await expect.poll(() => page.evaluate(() => window.deckoTest.get().snowPrints)).toBeGreaterThanOrEqual(3);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(pad).toBeHidden();
    await expect(page.locator('#seasonLabel')).toBeInViewport();
    await page.screenshot({ path: info.outputPath('phone-winter.png'), animations: 'disabled' });
  } finally {
    await context.close();
  }
});

test('riding the acorn cart through snow leaves two wheel ruts instead of footprints', async ({ page }, info) => {
  await openSavedIsland(page, { pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, carts: 1 } });
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(true);
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().snowRuts)).toBeGreaterThanOrEqual(8);
  await page.keyboard.up('ArrowRight');
  expect(await page.evaluate(() => window.deckoTest.get().snowPrints)).toBe(0);
  await page.screenshot({ path: info.outputPath('winter-cart-ruts.png'), animations: 'disabled' });

  // Stepping off goes back to footprints, and both fade the same way.
  await page.keyboard.press('b');
  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().snowPrints)).toBeGreaterThanOrEqual(3);
  await page.keyboard.up('ArrowLeft');
  await page.clock.fastForward(8000);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get())).toMatchObject({ snowPrints: 0, snowRuts: 0 });
});
