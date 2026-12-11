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
  await expect(page.getByRole('button', { name: '수박 씨앗 8코인에 사기' })).toHaveCount(0);
  await page.getByRole('button', { name: '순무 씨앗 3코인에 사기' }).click();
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
  await page.getByRole('button', { name: '순무 씨앗 · 1개' }).click();
  await tapCrop();
  await expect.poll(state).toMatchObject({ id: 'turnip', growth: 0 });
  await page.locator('#islandBagButton').click();
  await page.getByRole('button', { name: '물뿌리개 들기' }).click();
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
  await expect(page.locator('#freshProduce')).toContainText('순무 ×1');
});
