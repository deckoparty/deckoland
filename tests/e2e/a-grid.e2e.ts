import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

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
  await page.click('#world-submit');
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.get().map)).toMatchObject({ version: 2, grove: 'coastal-palms' });
  await page.click('#menuToggle');
  await page.click('#settings');
  await page.selectOption('#set-weather', 'clear');
  await page.selectOption('#set-time', 'day');
  await page.click('#closeModal');

  const patches = await page.evaluate(() => {
    const candidates = [528, 572, 616, 660, 704, 484, 440].map((x) => [
      { x, y: 486 },
      { x: x + 44, y: 486 },
      { x: x + 44, y: 522 },
    ]);
    return candidates.find((set) => set.every((p) => window.deckoTest.canLayPath(p)));
  });
  expect(patches).toBeDefined();
  await page.keyboard.press('3');
  for (const p of patches!) {
    const pointer = await page.evaluate(({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    }, p);
    await page.mouse.click(pointer.x, pointer.y);
    await expect.poll(() => page.evaluate((q) => window.deckoTest.groundAt(q), p)).toBe('path');
  }
  await page.keyboard.press('1');
  await page.screenshot({ path: info.outputPath('a-island-path-and-river.png'), animations: 'disabled' });
  await page.click('#mapButton');
  await expect(page.locator('#fullMap')).toBeVisible();
  await page.screenshot({ path: info.outputPath('a-island-map.png'), animations: 'disabled' });

  await page.locator('[data-panel="map"] [data-go="plaza"]').click();
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return p.x > 1100 && route === 0;
    },
    null,
    { timeout: 18_000 },
  );
  await page.click('#mapButton');
  await page.locator('[data-panel="map"] [data-go="south"]').click();
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return p.y > 1040 && route === 0;
    },
    null,
    { timeout: 20_000 },
  );
  const beach = await page.evaluate(() => {
    for (const y of [1265, 1240]) {
      for (const x of [570, 510, 650, 475]) {
        const { cam, scale } = window.deckoTest.get();
        if (window.deckoTest.clear(x, y)) return { x, y, screenX: (x - cam!.x) * scale, screenY: (y - cam!.y) * scale };
      }
    }
    return null;
  });
  expect(beach).not.toBeNull();
  await page.mouse.click(beach!.screenX, beach!.screenY);
  await page.waitForFunction(
    ({ x, y }) => {
      const { p, route } = window.deckoTest.get();
      return route === 0 && Math.hypot(p.x - x, p.y - y) < 9;
    },
    beach!,
    { timeout: 10_000 },
  );
  await page.screenshot({ path: info.outputPath('a-island-coast.png'), animations: 'disabled' });

  const original = await page.evaluate(() => JSON.stringify(window.deckoTest.get().map));
  await page.reload();
  await page.getByRole('button', { name: '봄섬', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => JSON.stringify(window.deckoTest.get().map))).toBe(original);
  for (const p of patches!) expect(await page.evaluate((q) => window.deckoTest.groundAt(q), p)).toBe('path');
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBe('{"unchanged":true}');
  expect(errors).toEqual([]);
});
