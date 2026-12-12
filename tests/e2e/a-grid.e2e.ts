import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { pickPlace } from './map-input';

test('A preview creates a separate island, places and reloads joined dirt, and renders an interactive map', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const url = pathToFileURL('덱코랜드 - A안 격자 테스트.html');
  url.searchParams.set('test', '1');
  url.searchParams.set('intro', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  await page.evaluate(() => localStorage.setItem('deckoland-worlds', '{"unchanged":true}'));
  await page.click('#arrival-solo');
  await page.fill('#world-name', '봄섬');
  await page.fill('#arrival-name', '덱코');
  const preset = TERRAIN_PRESETS[1];
  await page.getByRole('radio', { name: preset.name, exact: true }).check();
  await page.click('#world-submit');
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.get().map)).toEqual(preset.recipe);
  await page.click('#menuToggle');
  await page.click('#settings');
  await page.locator('#set-weather [value="clear"]').click();
  await page.locator('#set-time [value="day"]').click();
  await page.click('#closeModal');

  const nearScale = await page.evaluate(() => window.deckoTest.get().scale);
  await page.click('#menuToggle');
  await page.click('#settings');
  await page.locator('#cameraRange [value="wide"]').click();
  await page.click('#closeModal');
  expect(await page.evaluate(() => window.deckoTest.get().scale)).toBeLessThan(nearScale * 0.85);
  await page.click('#menuToggle');
  await page.click('#settings');
  await page.locator('#cameraRange [value="near"]').click();
  await page.click('#closeModal');

  await expect(page.locator('#quickSlots [data-empty]')).toHaveCount(5);
  await expect(page.locator('#quickSlots .quick-art')).toHaveText(['', '', '', '', '']);
  await expect(page.locator('#islandBagButton')).toBeVisible();
  await expect(page.locator('#toolBar #islandBagButton')).toHaveCount(0);
  expect(await page.evaluate(() => window.deckoTest.get().pocket)).toMatchObject({
    seeds: 12,
    benches: 0,
    mats: 0,
    fences: 0,
    flowers: 0,
    mailboxes: 0,
    saplings: 0,
    lanterns: 0,
  });
  const cell = (i: number) => page.locator(`#bagSlots [data-bag-cell="${i}"]`);
  const stash = (item: string) => page.locator(`#bagSlots [data-bag-cell]:has([data-item="${item}"])`);
  const drag = async (item: string, to: number) => {
    const a = (await stash(item).boundingBox())!;
    const b = (await cell(to).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
    await page.mouse.up();
  };
  await page.keyboard.press('3');
  await expect(page.locator('#drawer')).toBeHidden();
  await expect(page.locator('[data-quick-slot="2"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#islandBagButton').click();
  await expect(page.locator('#bagSlots [data-bag-cell]')).toHaveCount(20);
  await expect(page.locator('#bagSlots [data-quick-row][data-empty]')).toHaveCount(5);
  await expect(stash('path')).toHaveCount(0);
  await expect(stash('seeds')).toHaveAccessibleName('가방 6: 씨앗, 12개');
  const square = (await cell(0).boundingBox())!;
  expect(Math.abs(square.width - square.height)).toBeLessThan(1);
  await drag('seeds', 4);
  await expect(page.locator('[data-quick-slot="4"] .quick-art')).toHaveAttribute('data-item', 'seeds');
  await page.click('#closeModal');

  const navigate = async (name: 'plaza' | 'home' | 'south') => {
    await page.click('#mapButton');
    await pickPlace(page, name);
    await page.waitForFunction(
      (name) => {
        const { p, route } = window.deckoTest.get();
        const goal = window.deckoTest.places[name]!;
        return route === 0 && Math.hypot(p.x - goal.x, p.y - goal.y) < 35;
      },
      name,
      { timeout: 18000 },
    );
  };
  const tap = async (p: { x: number; y: number }) => {
    const pointer = await page.evaluate(({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    }, p);
    await page.mouse.click(pointer.x, pointer.y);
  };
  await navigate('plaza');
  const shop = await page.evaluate(() => window.deckoTest.places.shop!);
  await tap(shop);
  await page.waitForFunction(
    ({ x, y }) => {
      const { p, route } = window.deckoTest.get();
      return route === 0 && Math.hypot(p.x - x, p.y - y) < 40;
    },
    shop,
    { timeout: 12000 },
  );
  await page.keyboard.press('e');
  await expect(page.locator('#shopItems')).toBeVisible();
  await page.locator('#shopItems [value="path-kit"]').click();
  await page.locator('#shopBuy').click();
  await page.locator('#shopItems [value="rod"]').click();
  await page.locator('#shopBuy').click();
  await expect(page.locator('#shopCoins')).toHaveText('0');
  await expect(page.locator('#shopBuy')).toBeDisabled();
  await page.click('#closeModal');
  await navigate('home');
  await page.locator('#islandBagButton').click();
  await drag('path', 2);
  await page.click('#closeModal');
  await page.keyboard.press('3');
  await expect(page.locator('[data-quick-slot="2"]')).toHaveAttribute('aria-pressed', 'true');
  const patches = await page.evaluate(() => {
    const { p, cam, scale } = window.deckoTest.get();
    if (!cam || !scale) return undefined;
    const w = innerWidth / scale;
    const h = innerHeight / scale;
    const candidates: { x: number; y: number }[][] = [];
    // The map family now has actual cliffs and dry terrain varies. Search a visible,
    // valid L along the same save grid rather than assuming the old flat plot.
    for (let y = Math.ceil((cam.y + 64 - 18) / 36) * 36 + 18; y + 114 < cam.y + h; y += 36) {
      for (let x = Math.ceil((cam.x + 80) / 44) * 44; x + 86 < cam.x + w; x += 44) {
        candidates.push([
          { x, y },
          { x: x + 44, y },
          { x: x + 44, y: y + 36 },
        ]);
      }
    }
    candidates.sort((a, b) => Math.hypot(a[0]!.x - p.x, a[0]!.y - p.y) - Math.hypot(b[0]!.x - p.x, b[0]!.y - p.y));
    return candidates.find((set) =>
      set.every(
        (q) =>
          Math.hypot(q.x - p.x, q.y - p.y) > 60 && window.deckoTest.clear(q.x, q.y) && window.deckoTest.canLayPath(q),
      ),
    );
  });
  expect(patches).toBeDefined();
  for (const p of patches!) {
    const pointer = await page.evaluate(({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    }, p);
    await page.mouse.click(pointer.x, pointer.y);
    await expect.poll(() => page.evaluate((q) => window.deckoTest.groundAt(q), p)).toBe('path');
  }
  await page.keyboard.press('3');
  await page.screenshot({ path: info.outputPath('a-island-path-and-river.png'), animations: 'disabled' });
  await page.click('#mapButton');
  await expect(page.locator('#fullMap')).toBeVisible();
  await page.screenshot({ path: info.outputPath('a-island-map.png'), animations: 'disabled' });

  await pickPlace(page, 'plaza');
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return p.x > 1100 && route === 0;
    },
    null,
    { timeout: 18_000 },
  );
  await page.click('#mapButton');
  await pickPlace(page, 'south');
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return p.y > 1040 && route === 0;
    },
    null,
    { timeout: 20_000 },
  );
  await page.screenshot({ path: info.outputPath('a-island-coast.png'), animations: 'disabled' });

  const original = await page.evaluate(() => JSON.stringify(window.deckoTest.get().map));
  await page.reload();
  await page.getByRole('button', { name: '봄섬', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => JSON.stringify(window.deckoTest.get().map))).toBe(original);
  await expect(page.locator('[data-quick-slot="2"]')).toHaveAttribute('aria-label', '슬롯 3: 흙길');
  expect(await page.evaluate(() => window.deckoTest.get().pocket.rods)).toBe(1);
  await page.locator('#islandBagButton').click();
  await drag('rod', 1);
  await expect(cell(1).locator('.quick-art')).toHaveAttribute('data-item', 'rod');
  // A keyboard-accessible two-step move also swaps two occupied squares.
  await cell(4).focus();
  await page.keyboard.press('Enter');
  await cell(1).focus();
  await page.keyboard.press('Enter');
  await expect(cell(1).locator('.quick-art')).toHaveAttribute('data-item', 'seeds');
  await expect(cell(4).locator('.quick-art')).toHaveAttribute('data-item', 'rod');
  await page.click('#closeModal');
  await page.keyboard.press('5');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().tool)).toBe('rod');
  await expect(page.locator('[data-quick-slot="4"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-quick-slot="0"]').click();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().tool)).toBe('hand');
  await expect(page.locator('#drawer')).toBeHidden();
  await expect(page.locator('[data-quick-slot="0"]')).toHaveAttribute('aria-pressed', 'true');
  for (const p of patches!) expect(await page.evaluate((q) => window.deckoTest.groundAt(q), p)).toBe('path');
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBe('{"unchanged":true}');
  expect(errors).toEqual([]);
});

test('an existing offline v1 island opens with its furniture, savings and A inventory @smoke', async ({ page }) => {
  const url = pathToFileURL('덱코랜드 - 플레이.html');
  url.search = '?test&intro';
  const id = '3'.repeat(32);
  await page.goto(url.href);
  await page.evaluate((id) => {
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '오래된 섬' } }));
    localStorage.setItem(
      `deckoland-solo-${id}`,
      JSON.stringify({
        name: '덱코',
        coins: 37,
        map: { version: 1, seed: id },
        ground: { cells: {}, objects: { 897: { kind: 'bench', made: 123, picked: 0 } } },
        pocket: { seeds: 4, saplings: 2, benches: 1, mats: 0, fences: 0 },
      }),
    );
  }, id);
  await page.reload();
  await page.getByRole('button', { name: '오래된 섬', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.locator('#quickSlots [data-quick-slot]')).toHaveCount(5);
  const snapshot = await page.evaluate(() => window.deckoTest.get());
  expect(snapshot).toMatchObject({ coins: 37, map: { version: 2, source: 'v1', seed: id } });
  expect(snapshot.ground.objects[897]).toEqual({ kind: 'bench', made: 123, picked: 0 });
  expect(snapshot.pocket).toMatchObject({
    seeds: 4,
    saplings: 2,
    benches: 1,
    fences: 0,
    hoes: 1,
    rods: 1,
    pathKits: 1,
  });
  await page.locator('#islandBagButton').click();
  await page.locator('[data-bag-cell]:has([data-item="rod"])').click();
  await page.locator('[data-bag-cell="0"]').click();
  await page.locator('#closeModal').click();
  await page.locator('[data-quick-slot="0"]').click();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().tool)).toBe('rod');
  await page.keyboard.press('2');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().tool)).toBe('hand');
  await expect(page.locator('#drawer')).toBeHidden();
  await expect(page.locator('[data-quick-slot="1"]')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await page.getByRole('button', { name: '오래된 섬', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.get().pocket)).toEqual(snapshot.pocket);
});
