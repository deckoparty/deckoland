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

    // The generated meadow can put a tree on any fixed approach. Choose a
    // reachable stand with clearance on every side, then tap the real map.
    const map = page.locator('#fullMap');
    const approach = await map.evaluate((canvas: HTMLCanvasElement) => {
      const { bounds, places, clear } = window.deckoTest;
      const shop = places.shop!;
      const goal = [103, 124, 145, 88]
        .flatMap((dy) => [0, -22, 22, -44, 44].map((dx) => ({ x: shop.x + dx, y: shop.y + dy })))
        .find(({ x, y }) => [-16, 0, 16].every((dx) => [-16, 0, 16].every((dy) => clear(x + dx, y + dy))));
      if (!goal) throw new Error('No clear approach in front of this village shop');
      const s = Math.min((canvas.width - 12) / bounds.w, (canvas.height - 12) / bounds.h);
      const x = (canvas.width - bounds.w * s) / 2 + (goal.x - bounds.x) * s;
      const y = (canvas.height - bounds.h * s) / 2 + (goal.y - bounds.y) * s;
      return {
        goal,
        tap: { x: (x * canvas.clientWidth) / canvas.width, y: (y * canvas.clientHeight) / canvas.height },
      };
    });
    await map.tap({ position: approach.tap });
    await page.waitForFunction(
      ({ x, y }) => {
        const { p, route } = window.deckoTest.get();
        return route === 0 && Math.hypot(x - p.x, y - p.y) < 25;
      },
      approach.goal,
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
    await page.locator('#shopItems [value="rod"]').tap();
    await page.locator('#shopBuy').tap();
    await expect(page.locator('#shopCoins')).toHaveText('3');
    await page.locator('#closeModal').tap();
    await expect(page.getByRole('dialog', { name: '상점' })).toBeHidden();
    await page.locator('#go').tap();
    await expect(page.getByRole('dialog', { name: '상점' })).toBeVisible();
  } finally {
    await phone.close();
  }
});
