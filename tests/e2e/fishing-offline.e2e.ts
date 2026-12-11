import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

// A fresh offline file starts this test on the original island, with the legacy tool bar.
test('an offline catch awards one fish and growth and survives reopening the file', async ({ page, context }) => {
  await context.setOffline(true);
  const url = pathToFileURL('덱코랜드 - 플레이.html');
  url.searchParams.set('test', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  expect(await page.evaluate(() => window.deckoTest.get().netStatus)).toBe('solo');

  await page.getByRole('button', { name: '전체 지도 열기' }).click();
  await page.getByRole('button', { name: '남쪽 해안' }).click();
  await page.waitForFunction(() => window.deckoTest.get().p.y > 1170 && window.deckoTest.get().route === 0, null, {
    timeout: 25_000,
  });
  await page.getByRole('button', { name: '낚싯대' }).click();
  await page.keyboard.down('ArrowDown');
  try {
    await page.waitForFunction(() => window.deckoTest.get().p.y > 1270);
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  const water = await page.evaluate(() => {
    const { cam, scale } = window.deckoTest.get();
    return { x: (510 - cam!.x) * scale, y: (1350 - cam!.y) * scale };
  });
  await page.mouse.click(water.x, water.y);
  await expect(page.locator('#actionLabel')).toHaveText('입질! 낚아채기', { timeout: 10_000 });
  await page.keyboard.press('e');
  const catchToast = page.locator('#note[data-catch]');
  await expect(catchToast).toContainText('한 마리를 잡았어요!');
  const fishName = (await catchToast.textContent())!.split(' 한 마리')[0]!;
  const reward = () =>
    page.evaluate(() => {
      const { fish, xp, fishing } = window.deckoTest.get();
      return { fish, xp, fishing };
    });
  const caught = await reward();
  expect(caught).toMatchObject({ fish: 1, fishing: null });
  expect(caught.xp).toBeGreaterThan(0);

  await page.reload();
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  expect(await reward()).toEqual(caught);
  await page.keyboard.press('q');
  await page.locator('#fishingJournal summary').click();
  await expect(page.locator('#fishingCatches')).toContainText(`${fishName} · 바다1마리`);
});
