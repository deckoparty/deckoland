import { expect, test } from '@playwright/test';
import { cellAt } from '../../src/shared/grid';

test('buy and place an outdoor item, reload, then pick it up on a phone-sized screen', async ({ browser, baseURL }) => {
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
    const id = 'feed0123456789abcdef0123456789ab';
    await page.goto('/?test&intro');
    await page.evaluate((worldId) => {
      const map = { version: 2, seed: '12345678'.repeat(4) };
      localStorage.setItem(
        'deckoland-worlds',
        JSON.stringify({
          [worldId]: { mode: 'solo', id: worldId, title: '소풍 마을' },
        }),
      );
      localStorage.setItem(`deckoland-solo-${worldId}`, JSON.stringify({ name: '덱코', map, time: 'day' }));
    }, id);
    const reopen = async () => {
      await page.reload();
      await page.getByRole('button', { name: '소풍 마을' }).tap({ timeout: 8000 });
      await expect(page.locator('#arrival')).toBeHidden();
    };
    await reopen();

    const walk = async (point: { x: number; y: number }) => {
      expect(await page.evaluate((p) => window.deckoTest.go(p), point)).toBe(true);
      await expect
        .poll(
          () =>
            page.evaluate(({ x, y }) => {
              const { p, route } = window.deckoTest.get();
              return route ? 999 : Math.hypot(x - p.x, y - p.y);
            }, point),
          { timeout: 25000 },
        )
        .toBeLessThan(8);
    };
    const shop = await page.evaluate(() => window.deckoTest.places.shop!);
    await walk(shop);
    await page.locator('#go').tap();
    await expect(page.getByRole('dialog', { name: '상점' })).toBeVisible();
    await expect(page.locator('.shop-panel select')).toHaveCount(0);
    await page.getByRole('button', { name: '피크닉과 야영' }).tap();
    await expect(page.locator('#shopItems button')).toHaveCount(5);
    await page.getByRole('button', { name: '피크닉 바구니 8코인', exact: true }).tap();
    await expect(page.locator('#shopCoins')).toHaveText('8');
    await page.getByRole('button', { name: '피크닉 바구니 8코인에 사기' }).tap();
    await expect(page.locator('#shopCoins')).toHaveText('0');
    await expect(page.locator('#shopOwned')).toContainText('×1');
    await expect(page.locator('#shopReceipt')).toContainText('피크닉 바구니');
    await expect(page.locator('#shopBuy')).toBeDisabled();
    await page.locator('#closeModal').tap();

    const square = await page.evaluate(() => {
      const { clear, canLayPath, places } = window.deckoTest;
      const p = places.shop!;
      for (const dx of [-44, 44, -88, 88, -132, 132])
        for (const dy of [36, 72, 108, 144]) {
          const x = Math.floor((p.x + dx + 1254) / 44) * 44 - 1232;
          const y = Math.floor((p.y + dy) / 36) * 36 + 18;
          if (canLayPath({ x, y }) && clear(x, y + 35)) return { x, y };
        }
      throw new Error('No open cell near shop');
    });
    const stand = { x: square.x, y: square.y + 35 };
    await walk(stand);
    const index = cellAt(square);
    const pick = async () => {
      const position = () =>
        page.evaluate(({ x, y }) => {
          const { cam, scale } = window.deckoTest.get();
          return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
        }, square);
      let last = await position();
      await expect
        .poll(async () => {
          const next = await position();
          const moved = Math.hypot(next.x - last.x, next.y - last.y);
          last = next;
          return moved;
        })
        .toBeLessThan(1);
      await page.touchscreen.tap(last.x, last.y);
    };
    await page.locator('#trayToggle').tap();
    await page.locator('#islandBagButton').tap();
    await expect(page.locator('#bagSlots [data-bag-cell]')).toHaveCount(20);
    const basket = page.getByRole('button', { name: /^가방 \d+: 피크닉 바구니$/ });
    await basket.tap();
    await pick();
    await expect(page.locator('#outdoorHint')).toHaveText('북쪽 · 놓을 수 있어요.');
    await page.keyboard.press('r');
    await expect(page.locator('#outdoorHint')).toHaveText('동쪽 · 놓을 수 있어요.');
    await page.locator('#outdoorRotate').tap();
    await expect(page.locator('#outdoorHint')).toHaveText('남쪽 · 놓을 수 있어요.');
    await page.locator('#outdoorConfirm').tap();
    const state = () => page.evaluate((cell) => window.deckoTest.get().ground.outdoor?.[cell], index);
    await expect.poll(state).toMatchObject({ id: 'picnic-basket', rotation: 2, ownerId: '0' });

    await reopen();
    await expect.poll(state).toMatchObject({ id: 'picnic-basket', rotation: 2, ownerId: '0' });
    await walk(stand);
    await page.locator('#trayToggle').tap();
    await page.locator('#islandBagButton').tap();
    await page.getByRole('button', { name: '놓아 둔 물건 거두기' }).tap();
    await pick();
    await expect(page.locator('#outdoorHint')).toHaveText('가방에 다시 넣을 수 있어요.');
    await page.locator('#outdoorConfirm').tap();
    await expect.poll(state).toBeUndefined();
    await page.locator('#trayToggle').tap();
    await page.locator('#islandBagButton').tap();
    await expect(basket).toBeVisible();
    await basket.click({ modifiers: ['Shift'] });
    await page.getByRole('button', { name: '가방 1: 비어 있음' }).tap();
    await page.locator('#closeModal').tap();
    await page.keyboard.press('1');
    await expect(page.locator('#outdoorCurrent')).toHaveText('피크닉 바구니');
  } finally {
    await phone.close();
  }
});
