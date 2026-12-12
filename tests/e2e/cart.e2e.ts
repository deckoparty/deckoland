import { expect, type Page, test } from '@playwright/test';
import { pickPlace } from './map-input';

async function tapWorld(page: Page, x: number, y: number) {
  const point = await page.evaluate(
    ({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    },
    { x, y },
  );
  await page.mouse.click(point.x, point.y);
}

/** Holds a direction key and returns how far the Decko's feet moved. */
async function stride(page: Page, key: string, ms: number): Promise<number> {
  const before = await page.evaluate(() => window.deckoTest.get().p);
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => window.deckoTest.get().p);
  return Math.hypot(after.x - before.x, after.y - before.y);
}

/** Pick a place on the island and wait for the actual walk. */
async function walkTo(page: Page, name: string) {
  await page.locator('#mapButton').click();
  await pickPlace(page, name);
  await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeHidden();
  await page.waitForFunction(
    (name) => {
      const { p, route } = window.deckoTest.get();
      const q = window.deckoTest.places[name]!;
      return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 33;
    },
    name,
    // Crossing the island at walking speed can be slow on CI renderers.
    { timeout: 40_000 },
  );
}

const quick = (page: Page, i: number) => page.locator(`#quickSlots [data-quick-slot="${i}"]`);

test('buy a cart, ride it from the quick slot, and step off to pick up a tool', async ({ page }, info) => {
  test.setTimeout(115_000);
  const map = { version: 2, seed: '12345678'.repeat(4) } as const;
  const id = 'b1ce0000000000000000000000000000';
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, map }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '수레 마을' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map, coins: 70, time: 'day', weather: 'clear' }),
      );
    },
    { id, map },
  );
  await page.reload();
  await page.getByRole('button', { name: '수레 마을' }).click();
  await page.keyboard.press('b');
  await expect(page.locator('#note')).toHaveText('상점에서 수레를 사면 탈 수 있어요.');
  expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(false);

  await walkTo(page, 'plaza');
  const shop = await page.evaluate(() => window.deckoTest.places.shop!);
  await tapWorld(page, shop.x, shop.y);
  await page.waitForFunction(() => {
    if (!document.querySelector<HTMLElement>('[data-panel="shop"]')!.hidden) return true;
    const { p, route } = window.deckoTest.get();
    const q = window.deckoTest.places.shop!;
    return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 40;
  });
  if (!(await page.locator('#shopItems').isVisible())) await page.keyboard.press('e');
  await page.locator('#shopItems [value="cart"]').click();
  const buy = page.locator('#shopBuy');
  await expect(buy).toHaveText('60코인에 사기');
  await page.screenshot({ path: info.outputPath('cart-shop.png') });
  await buy.click();
  await expect(page.locator('#shopCoins')).toHaveText('10');
  await expect(buy).toHaveText('샀어요');
  await expect(buy).toBeDisabled();
  await page.locator('#shopItems [value="hoe"]').click();
  await page.locator('#shopBuy').click();
  expect(await page.evaluate(() => window.deckoTest.get().pocket)).toMatchObject({ carts: 1, hoes: 1 });
  await page.locator('#closeModal').click();

  // The cart lands in the empty quick row; there is no separate ride button in the world.
  await expect(quick(page, 0)).toHaveAttribute('aria-label', '슬롯 1: 도토리 수레');
  await expect(page.locator('#cartToggle')).toHaveCount(0);

  // Put the hoe beside it from the bag.
  await page.keyboard.press('q');
  await page.locator('#bagSlots [data-bag-cell][aria-label$="괭이"]').click();
  await page.locator('#bagSlots [data-bag-cell="1"]').click();
  await page.locator('#closeModal').click();
  await expect(quick(page, 1)).toHaveAttribute('aria-label', '슬롯 2: 괭이');

  // Compare the same held key on foot and on the cart.
  await walkTo(page, 'plaza');
  const onFoot = await stride(page, 'd', 350);
  await stride(page, 'a', 350);
  await page.keyboard.press('1');
  await expect(quick(page, 0)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(true);
  expect(await page.evaluate(() => window.deckoTest.avatar()?.cart)).toBe(true);
  const riding = await stride(page, 'd', 350);
  expect(riding).toBeGreaterThan(onFoot * 1.35);
  await page.screenshot({ path: info.outputPath('cart-riding.png') });

  // Taking out the hoe steps off the cart; getting back on puts the hoe away.
  await page.keyboard.press('2');
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ riding: false, tool: 'hoe' });
  await expect(quick(page, 0)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#note')).toHaveText('수레에서 내렸어요.');
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ riding: true, tool: 'hand' });
  await quick(page, 0).click();
  expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(false);
  await expect(page.locator('#field canvas')).toBeFocused();

  // Riding is not saved: after a reload the cart stays in its slot and the Decko is on foot.
  await page.keyboard.press('1');
  await page.reload();
  await page.getByRole('button', { name: '수레 마을' }).click();
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ riding: false, coins: 6 });
  await expect(quick(page, 0)).toHaveAttribute('aria-label', '슬롯 1: 도토리 수레');
});

test('touch: tapping the cart in the quick row rides it on a narrow phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    const id = 'b1ce0000000000000000000000000002';
    await page.goto('/?test&intro');
    await page.evaluate((id) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '좁은 마을' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({
          name: '덱코',
          map: { version: 2, seed: '12345678'.repeat(4) },
          pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, carts: 1 },
          time: 'day',
          weather: 'clear',
        }),
      );
    }, id);
    await page.reload();
    await page.getByRole('button', { name: '좁은 마을' }).click();
    const slot = quick(page, 0);
    await expect(slot).toHaveAttribute('aria-label', '슬롯 1: 도토리 수레');
    await page.locator('#trayToggle').tap();
    await expect(slot).toBeInViewport({ ratio: 1 });
    await slot.tap();
    await expect(slot).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(true);
    await page.locator('#trayToggle').tap();
    await slot.tap();
    await expect(slot).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await context.close();
  }
});

test('an older island without quick slots rides the cart from the bag', async ({ page }) => {
  const id = 'b1ce0000000000000000000000000003';
  await page.goto('/?test&intro');
  await page.evaluate((id) => {
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '옛 마을' } }));
    localStorage.setItem(
      `deckoland-solo-${id}`,
      JSON.stringify({
        name: '덱코',
        map: { version: 1, seed: id },
        pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, carts: 1 },
      }),
    );
  }, id);
  await page.reload();
  await page.getByRole('button', { name: '옛 마을' }).click();
  await expect(page.locator('#quickSlots')).toBeHidden();
  await page.keyboard.press('2');
  expect(await page.evaluate(() => window.deckoTest.get().tool)).toBe('hoe');
  await page.keyboard.press('q');
  const cart = page.getByRole('button', { name: '도토리 수레' });
  await cart.click();
  await expect(page.locator('[data-panel="bag"]')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ riding: true, tool: 'hand' });
  await expect(page.locator('#field canvas')).toBeFocused();
  await page.keyboard.press('2');
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ riding: false, tool: 'hoe' });
});
