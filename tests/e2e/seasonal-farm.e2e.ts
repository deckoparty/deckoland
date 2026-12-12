import { expect, test } from '@playwright/test';
import { cellAt } from '../../src/shared/grid';
import { islandDayStart } from '../../src/shared/seasons';

test('shop for a seasonal seed, water it, let rain help, and harvest from the saved garden', async ({ page }) => {
  const start = islandDayStart(0) + 60 * 60_000;
  const crop = { x: 1320, y: 486 };
  const cell = cellAt(crop);
  const id = 'fada0123456789abcdef0123456789ab';
  await page.clock.setFixedTime(start);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, cell }) => {
      const map = { version: 2, seed: '12345678'.repeat(4) };
      localStorage.setItem(
        'deckoland-worlds',
        JSON.stringify({
          [id]: { mode: 'solo', id, title: '봄날 텃밭' },
        }),
      );
      const ground = { cells: { [cell]: -3 }, objects: {} };
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map, time: 'day', weather: 'rain', ground }),
      );
    },
    { id, cell },
  );
  const reopen = async () => {
    await page.reload();
    await page.getByRole('button', { name: '봄날 텃밭' }).click({ timeout: 8000 });
    await expect(page.locator('#arrival')).toBeHidden();
  };
  await reopen();

  const walk = async (p: { x: number; y: number }) => {
    expect(await page.evaluate((spot) => window.deckoTest.go(spot), p)).toBe(true);
    await page.waitForFunction(
      ({ x, y }) => {
        const { p, route } = window.deckoTest.get();
        return route === 0 && Math.hypot(x - p.x, y - p.y) < 8;
      },
      p,
      { timeout: 25_000 },
    );
  };
  const shop = await page.evaluate(() => window.deckoTest.places.shop!);
  await walk(shop);
  await page.keyboard.press('e');
  await expect(page.locator('#shopItems')).toBeVisible();
  await expect(page.locator('#shopItems')).not.toContainText('수박 씨앗');
  await page.getByRole('button', { name: '순무 씨앗 3코인', exact: true }).click();
  await page.getByRole('button', { name: '순무 씨앗 3코인에 사기' }).click();
  await page.getByRole('button', { name: '물뿌리개 4코인', exact: true }).click();
  await page.getByRole('button', { name: '물뿌리개 4코인에 사기' }).click();
  await page.locator('#closeModal').click();
  const stand = { x: crop.x + 44, y: crop.y + 35 };
  await walk(stand);
  const tapCrop = async () => {
    const inView = () =>
      page.evaluate(({ x, y }) => {
        const { cam, scale } = window.deckoTest.get();
        return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
      }, crop);
    let before = await inView();
    await expect
      .poll(async () => {
        const next = await inView();
        const drift = Math.hypot(next.x - before.x, next.y - before.y);
        before = next;
        return drift;
      })
      .toBeLessThan(1);
    await page.mouse.click(before.x, before.y);
  };
  const state = () => page.evaluate((cell) => window.deckoTest.get().ground.farm?.crops[cell], cell);
  await page.locator('#islandBagButton').click();
  await page.getByRole('button', { name: /가방 \d+: 순무 씨앗$/ }).click();
  await expect(page.locator('#drawer')).toBeHidden();
  await tapCrop();
  await expect.poll(state).toMatchObject({ id: 'turnip', growth: 0 });
  await page.locator('#islandBagButton').click();
  await page.getByRole('button', { name: /가방 \d+: 물뿌리개$/ }).click({ modifiers: ['Shift'] });
  await page.locator('#bagSlots [data-bag-cell="0"]').click();
  await page.locator('#closeModal').click();
  await page.keyboard.press('1');
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.avatar()?.held))
    .toMatchObject({ tool: 'held-watering' });
  await expect(page.getByRole('button', { name: '물뿌리개 내려놓기' })).toBeVisible();
  await tapCrop();
  await expect.poll(state).toMatchObject({ id: 'turnip', wet: 0, growth: 0 });
  await tapCrop();
  await expect(page.locator('#note')).toContainText('이미 물을 충분히');
  await page.clock.setFixedTime(islandDayStart(2) + 60 * 60_000);
  await reopen();
  await walk(stand);
  await tapCrop();
  await expect.poll(state).toBeUndefined();
  await page.locator('#islandBagButton').click();
  await expect(page.getByRole('button', { name: /가방 \d+: 순무$/ })).toBeVisible();
  await expect(page.locator('#inventoryHint')).toBeHidden();
});

test('phone bag keeps the first five slots across pages and taps a real sprinkler into the world', async ({
  browser,
  baseURL,
}) => {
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
    await page.clock.setFixedTime(islandDayStart(0) + 3_600_000);
    await page.goto('/?test&intro');
    const id = 'fada0123456789abcdef0123456789ac';
    await page.evaluate((id) => {
      const map = { version: 2, seed: '12345678'.repeat(4) };
      const pocket = {
        seeds: 9,
        saplings: 2,
        benches: 1,
        mats: 1,
        flowers: 2,
        fences: 4,
        lanterns: 1,
        mailboxes: 1,
        hoes: 1,
        rods: 1,
        pathKits: 1,
        axes: 1,
        pickaxes: 1,
        carts: 1,
        stone: 2,
        wood: 2,
        farm: {
          can: true,
          sprinklers: 1,
          seeds: { turnip: 1, strawberry: 1, pea: 1, tomato: 1, pumpkin: 1 },
          produce: { spinach: 2, cabbage: 1, watermelon: 1, radish: 1 },
        },
      };
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '텃밭 물길' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map, time: 'day', pocket, fish: 1, fruit: 1, harvest: 1 }),
      );
      localStorage.setItem(`slots:${id}:0`, JSON.stringify({ items: ['hoe', null, 'farm:can', null, null] }));
    }, id);
    await page.reload();
    await page.getByRole('button', { name: '텃밭 물길' }).tap({ timeout: 8_000 });
    await expect(page.locator('#arrival')).toBeHidden();
    const tile = { x: 1320, y: 486 };
    const stand = { x: 1364, y: 521 };
    expect(await page.evaluate((spot) => window.deckoTest.go(spot), stand)).toBe(true);
    await page.waitForFunction(
      ({ x, y }) => {
        const { p, route } = window.deckoTest.get();
        return route === 0 && Math.hypot(p.x - x, p.y - y) < 8;
      },
      stand,
      { timeout: 35_000 },
    );

    await page.locator('#trayToggle').tap();
    await page.locator('#islandBagButton').tap();
    const quick = page.locator('#bagSlots [data-bag-cell="2"]');
    await expect(quick).toHaveAccessibleName('가방 3: 물뿌리개');
    await expect(page.locator('#pocketPage')).toHaveText('1 / 2');
    const sprinklerButton = page.getByRole('button', { name: /가방 \d+: 스프링클러$/ });
    if (!(await sprinklerButton.count())) await page.locator('#pocketNext').tap();
    await expect(quick).toHaveAccessibleName('가방 3: 물뿌리개');
    await expect(page.locator('#bagSlots [data-bag-cell]')).toHaveCount(20);
    await sprinklerButton.tap();
    await expect(page.locator('#drawer')).toBeHidden();
    const point = () =>
      page.evaluate(({ x, y }) => {
        const { cam, scale } = window.deckoTest.get();
        return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
      }, tile);
    let target = await point();
    await expect
      .poll(async () => {
        const next = await point();
        const delta = Math.hypot(target.x - next.x, target.y - next.y);
        target = next;
        return delta;
      })
      .toBeLessThan(1);
    await page.touchscreen.tap(target.x, target.y);
    expect(
      await page.evaluate((cell) => window.deckoTest.get().ground.farm?.sprinklers[cell]?.owner, cellAt(tile)),
    ).toBe(0);
    await expect(page.getByRole('button', { name: '스프링클러 내려놓기' })).toBeHidden();
  } finally {
    await phone.close();
  }
});
