import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

// The production single-file build, opening real saved v3s of all three coast
// families. No renderer stubs, seeded browser randomness or movement bypass.
test('seeded island families render different maps and keep their coast after reload', async ({ page }, info) => {
  const url = pathToFileURL('덱코랜드 - 플레이.html');
  url.search = '?test&intro';
  const picks = [
    [1, '서쪽 만'],
    [0, '가운데 물길'],
    [4, '동쪽 하구'],
  ] as const;
  const imageHashes: string[] = [];
  await page.goto(url.href);
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  await page.evaluate(
    (entries) => {
      const worlds: Record<string, unknown> = {};
      for (const { seed, title } of entries) {
        worlds[seed] = { id: seed, title, mode: 'solo' };
        localStorage.setItem(
          `deckoland-solo-${seed}`,
          JSON.stringify({ name: '모래', map: { version: 3, seed }, weather: 'clear', time: 'day' }),
        );
      }
      localStorage.setItem('deckoland-worlds', JSON.stringify(worlds));
    },
    picks.map(([i, title]) => ({
      seed: createHash('sha256').update(`seed-suite:${i}`).digest('hex').slice(0, 32),
      title,
    })),
  );
  for (const [index, title] of picks) {
    await page.reload();
    await page.getByRole('button', { name: title, exact: true }).click();
    await expect(page.locator('#arrival')).toBeHidden();
    await page.click('#mapButton');
    await expect(page.locator('#fullMap')).toBeVisible();
    const map = await page.locator('#fullMap').screenshot({ path: info.outputPath(`world-${index}-map.png`) });
    imageHashes.push(createHash('sha256').update(map).digest('hex'));
    if (index !== 4) continue;
    // The large canvas can repaint while the native dialog finishes entering.
    // Activate the real destination button through its keyboard path, rather
    // than relying on a stale pointer position after taking a canvas screenshot.
    await page.getByRole('button', { name: /^남쪽 해안/ }).press('Enter');
    await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeHidden();
    await page.waitForFunction(
      () => {
        const south = window.deckoTest.places.south!;
        const { p, route } = window.deckoTest.get();
        return Math.hypot(p.x - south.x, p.y - south.y) < 10 && !route;
      },
      null,
      { timeout: 20_000 },
    );
    await page.screenshot({ path: info.outputPath('east-mouth-southern-beach.png') });
    const before = await page.evaluate(() => window.deckoTest.get().map);
    await page.reload();
    await page.getByRole('button', { name: title, exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.deckoTest.get().map)).toEqual(before);
  }
  expect(new Set(imageHashes).size).toBe(3);
});
