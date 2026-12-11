import { expect, test } from '@playwright/test';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';

test('in the app a solo village becomes a shared one on the same island, and the list offers nothing more to create', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&intro&app');
  await page.waitForFunction(() => document.getElementById('loading')?.hidden);
  await page.evaluate((id) => {
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title: '소나무섬', mode: 'solo' } }));
    localStorage.setItem(
      `deckoland-solo-${id}`,
      JSON.stringify({
        name: '솔이',
        map: { version: 4, seed: id },
        coins: 77,
        fruit: 3,
        xp: 120,
        pocket: { seeds: 9, saplings: 2, benches: 1, mats: 1 },
      }),
    );
    localStorage.setItem('deckoland-identity', JSON.stringify({ name: '솔이', kind: 'red', color: '#d9534f' }));
  }, seed);
  await page.reload();
  await page.getByRole('button', { name: '소나무섬', exact: true }).press('Enter');
  await expect(page.locator('#arrival')).toBeHidden();
  await page.waitForTimeout(2500);
  await page.locator('#app-village').click();

  // A solo village offers the switch in its share panel.
  await page.locator('#menuToggle').dispatchEvent('click');
  await page.locator('#villageShare').click();
  await page.locator('#shareConvert').click();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().netStatus), { timeout: 20_000 }).toBe('online');
  expect(await page.evaluate(() => window.deckoTest.get().map)).toEqual({ version: 4, seed });
  // Everything the village owned comes along: coins, goods, the Decko's growth.
  const mine = await page.evaluate(() => window.deckoTest.get());
  expect(mine.coins).toBeGreaterThanOrEqual(77);
  expect(mine.fruit).toBe(3);
  expect(mine.xp).toBeGreaterThanOrEqual(120);
  expect(mine.pocket).toMatchObject({ seeds: 9, saplings: 2, benches: 1, mats: 1 });

  // Now it is shared: there is an invite link, no switch, and no village left to create.
  await page.locator('#menuToggle').dispatchEvent('click');
  await page.locator('#villageShare').click();
  await expect(page.locator('#shareActions')).toBeVisible();
  await expect(page.locator('#shareConvert')).toBeHidden();
  await page.locator('#closeModal').click();
  await page.locator('#menuToggle').dispatchEvent('click');
  await page.locator('#worldSelect').click();
  await expect(page.locator('#arrival')).toBeVisible();
  await expect(page.locator('#arrival-solo')).toBeHidden();
  await expect(page.locator('#arrival-new')).toBeHidden();
  await expect(page.locator('#arrival-code')).toBeVisible();
});
