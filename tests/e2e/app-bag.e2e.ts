import { expect, type Locator, test } from '@playwright/test';

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'compact touch' : 'compact mouse', () => {
    test.use({ hasTouch });

    test('storage has no quick slots and confirms before using a thing', async ({ page }) => {
      const press = (item: Locator) => (hasTouch ? item.tap() : item.click());
      const seed = 'e9553817880e93a3b5c1113df5d3a0f5';
      await page.setViewportSize({ width: 400, height: 640 });
      await page.goto('/?test&intro&app');
      await page.waitForFunction(() => document.getElementById('loading')!.hidden);
      await page.evaluate((id) => {
        localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title: '소나무섬', mode: 'solo' } }));
        localStorage.setItem(
          `deckoland-solo-${id}`,
          JSON.stringify({
            name: '솔이',
            map: { version: 3, seed: id },
            pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, hoes: 1, rods: 1, flowers: 0, mailboxes: 0 },
            harvest: 0,
            fruit: 2,
            hunger: 40,
            weather: 'clear',
            time: 'day',
          }),
        );
      }, seed);
      await page.clock.setFixedTime(new Date('2026-10-01T03:00:00Z'));
      await page.reload();
      await page.getByRole('button', { name: '소나무섬', exact: true }).press('Enter');
      await expect(page.locator('#arrival')).toBeHidden();
      const fullness = page.getByRole('meter', { name: '포만감' });
      await expect(fullness).toHaveAttribute('aria-valuenow', '40');
      await expect(page.locator('#appDock')).toBeHidden();
      await press(page.locator('#app-village'));
      await expect(fullness).toBeVisible();
      await press(page.locator('#dockBag'));
      await expect(page.locator('#appGrowth')).toBeHidden();
      await expect(page.locator('#bagSlots')).not.toContainText('빠른 슬롯');
      await expect(page.locator('#fishingJournal')).toBeHidden();
      const stash = (item: string) =>
        page.locator(`#bagSlots [data-bag-cell]:has([data-item${item.endsWith(':') ? '^' : ''}="${item}"])`);
      // Seeds only work next to a tilled bed.
      await press(page.locator('#bagSlots').getByRole('button', { name: /씨앗/ }));
      await expect(page.locator('#itemAskText')).toHaveText('여기선 못 써요. 밭에서 써 보세요.');
      await expect(page.locator('#itemAskButtons')).toBeHidden();
      // Fruit asks whether to eat it, and eating fills hunger.
      await press(stash('fruit'));
      await expect(page.locator('#itemAskText')).toHaveText('과일을 먹을까요?');
      await press(page.locator('#itemAskNo'));
      await expect(page.locator('#itemAsk')).toBeHidden();
      expect(await page.evaluate(() => window.deckoTest.get().fruit)).toBe(2);
      await press(stash('fruit'));
      await press(page.locator('#itemAskYes'));
      await expect(page.locator('#itemAskText')).toHaveText('맛있게 먹었어요. 포만감 46 / 100');
      expect(await page.evaluate(() => window.deckoTest.get().fruit)).toBe(1);
      await press(page.locator('#closeModal'));
      await expect(fullness).toHaveAttribute('aria-valuenow', '46');
      await expect(page.locator('#hungerValue')).toHaveText('46');
    });
  });
}

test('compact storage confirms pet and outdoor furniture use without dropping either feature', async ({ page }) => {
  const id = '04d1c000000000000000000000000000';
  await page.setViewportSize({ width: 400, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro&app');
  await page.waitForFunction(() => document.getElementById('loading')!.hidden);
  await page.evaluate((id) => {
    const title = '카멜레온과 쉬는 섬';
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title, mode: 'solo' } }));
    localStorage.setItem(
      `deckoland-solo-${id}`,
      JSON.stringify({
        name: '솔이',
        map: { version: 4, seed: id, family: 'inlet' },
        pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, chameleons: 1, outdoor: { 'picnic-basket': 1 } },
      }),
    );
  }, id);
  await page.reload();
  await page.getByRole('button', { name: '카멜레온과 쉬는 섬' }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  await page.locator('#app-village').click();
  await expect.poll(() => page.evaluate(() => window.deckoTest.avatar()?.pet ?? null)).not.toBeNull();
  await page.locator('#dockBag').click();
  await page.locator('#bagSlots [data-bag-cell]:has([data-item="chameleon"])').click();
  await expect(page.locator('#itemAskText')).toContainText('쉬게 할까요?');
  await page.locator('#itemAskNo').click();
  expect(await page.evaluate(() => window.deckoTest.get().pet)).toBe(true);
  await page.locator('#bagSlots [data-bag-cell]:has([data-item="chameleon"])').click();
  await page.locator('#itemAskYes').click();
  await expect(page.locator('#drawer')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.deckoTest.avatar()?.pet ?? null)).toBeNull();

  await page.locator('#dockBag').click();
  await page.locator('#bagSlots [data-bag-cell]:has([data-item="outdoor:picnic-basket"])').click();
  await expect(page.locator('#itemAskText')).toContainText('놓을까요?');
  await page.locator('#itemAskYes').click();
  await expect(page.locator('#drawer')).toBeHidden();
  await expect(page.locator('#outdoorCancel')).toBeVisible();
});
