import { expect, test } from '@playwright/test';

test('tapping the shop on a phone walks to its door and opens the counter @smoke', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await phone.newPage();
    await page.goto('/?test&intro');
    await page.locator('#arrival-new').tap();
    await page.locator('#world-name').fill('상점 확인 마을');
    await page.locator('#arrival-name').fill('솔잎');
    await page.locator('#world-submit').tap();
    await expect(page.locator('#arrival')).toBeHidden();
    await page.locator('#mapButton').tap();

    const approach = 124;
    const point = await page.locator('#fullMap').evaluate((element, offset) => {
      const canvas = element as HTMLCanvasElement;
      const { bounds, places } = window.deckoTest;
      const shop = places.shop!;
      const s = Math.min((canvas.width - 12) / bounds.w, (canvas.height - 12) / bounds.h);
      const x = (canvas.width - bounds.w * s) / 2 + (shop.x - bounds.x) * s;
      const y = (canvas.height - bounds.h * s) / 2 + (shop.y + offset - bounds.y) * s;
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (x * r.width) / canvas.width, y: r.top + (y * r.height) / canvas.height };
    }, approach);
    await page.touchscreen.tap(point.x, point.y);
    await page.waitForFunction(
      (offset) => {
        const { p, route } = window.deckoTest.get();
        const shop = window.deckoTest.places.shop!;
        return route === 0 && Math.hypot(shop.x - p.x, shop.y + offset - p.y) < 25;
      },
      approach,
      { timeout: 30_000 },
    );
    const distanceFromDoor = () =>
      page.evaluate(() => {
        const { p } = window.deckoTest.get();
        const door = window.deckoTest.places.shop!;
        return Math.hypot(p.x - door.x, p.y - door.y);
      });
    expect(await distanceFromDoor()).toBeGreaterThan(65);
    // Give the scrolling camera time to settle before targeting the art.
    const target = () =>
      page.evaluate(() => {
        const { cam, scale } = window.deckoTest.get();
        const door = window.deckoTest.places.shop!;
        return { x: (door.x - cam!.x) * scale, y: (door.y - 58 - cam!.y) * scale };
      });
    let previous = await target();
    await expect
      .poll(async () => {
        const current = await target();
        const change = Math.hypot(current.x - previous.x, current.y - previous.y);
        previous = current;
        return change;
      })
      .toBeLessThan(1);
    await page.touchscreen.tap(previous.x, previous.y);
    await expect(page.getByRole('dialog', { name: '상점' })).toBeVisible();
    expect(await distanceFromDoor()).toBeLessThan(6);
    await expect(page.locator('#shopItems')).toBeVisible();
    await page.locator('[data-buy="rod"]').tap();
    await expect(page.locator('#shopCoins')).toHaveText('3');
    await page.locator('#closeModal').tap();
    await expect(page.getByRole('dialog', { name: '상점' })).toBeHidden();
    await page.locator('#go').tap();
    await expect(page.getByRole('dialog', { name: '상점' })).toBeVisible();
  } finally {
    await phone.close();
  }
});
