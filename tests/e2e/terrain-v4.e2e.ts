import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('served v4 island recipes draw unlike coastlines and retain the selected family on reload', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro');
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  const examples = [
    { id: 'e9553817880e93a3b5c1113df5d3a0f5', title: '습지 테스트', family: 'wetlands' },
    { id: 'f9553817880e93a3b5c1113df5d3a0f5', title: '반도 테스트', family: 'peninsula' },
  ] as const;
  await page.evaluate((specs) => {
    localStorage.setItem(
      'deckoland-worlds',
      JSON.stringify(Object.fromEntries(specs.map(({ id, title }) => [id, { id, title, mode: 'solo' }]))),
    );
    for (const { id, family } of specs) {
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({
          name: '테스트 덱코',
          weather: 'clear',
          time: 'day',
          map: { version: 4, seed: id, family },
        }),
      );
    }
  }, examples);

  const hashes: string[] = [];
  for (const { id, title, family } of examples) {
    await page.reload();
    await page.getByRole('button', { name: title, exact: true }).press('Enter');
    await expect(page.locator('#arrival')).toBeHidden();
    const map = { version: 4, seed: id, family };
    await expect.poll(() => page.evaluate(() => window.deckoTest.get().map)).toEqual(map);
    await page.locator('#mapButton').press('Enter');
    await expect(page.locator('#fullMap')).toBeVisible();
    const png = await page.locator('#fullMap').screenshot({ path: info.outputPath(`${family}-v4.png`) });
    hashes.push(createHash('sha256').update(png).digest('hex'));
    if (family === 'peninsula') {
      await page.getByRole('button', { name: /^남쪽 해안/ }).press('Enter');
      await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeHidden();
      await page.waitForFunction(
        () => {
          const { p, route } = window.deckoTest.get();
          const south = window.deckoTest.places.south!;
          return !route && Math.hypot(p.x - south.x, p.y - south.y) < 10;
        },
        null,
        { timeout: 20_000 },
      );
      await page.reload();
      await page.getByRole('button', { name: title, exact: true }).press('Enter');
      await expect.poll(() => page.evaluate(() => window.deckoTest.get().map)).toEqual(map);
    }
  }
  expect(new Set(hashes).size).toBe(examples.length);
});
