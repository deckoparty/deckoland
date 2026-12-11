import { expect, type Page, test } from '@playwright/test';

const quick = (page: Page, i: number) => page.locator(`#quickSlots [data-quick-slot="${i}"]`);
const petColor = (page: Page) => page.evaluate(() => window.deckoTest.avatar()?.pet ?? null);

async function setWeather(page: Page, weather: string): Promise<void> {
  await page.click('#menuToggle');
  await page.click('#settings');
  await page.selectOption('#set-weather', weather);
  await page.click('#closeModal');
}

test('the baby chameleon rides on the head, hops off from its quick slot and turns with the weather', async ({
  page,
}, info) => {
  const id = 'c4a3e1e0000000000000000000000000';
  await page.goto('/?test&intro');
  await page.evaluate((id) => {
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '카멜레온 마을' } }));
    localStorage.setItem(
      `deckoland-solo-${id}`,
      JSON.stringify({
        name: '덱코',
        map: { version: 2, seed: '12345678'.repeat(4) },
        pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, chameleons: 1 },
        time: 'day',
        weather: 'clear',
        season: 'summer',
      }),
    );
  }, id);
  await page.reload();
  await page.getByRole('button', { name: '카멜레온 마을' }).click();

  // A new pet takes the first quick slot and is out on the head straight away.
  const slot = quick(page, 0);
  await expect(slot).toHaveAttribute('aria-label', '슬롯 1: 아기 카멜레온');
  await expect(slot).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.deckoTest.get().pet)).toBe(true);
  await expect.poll(() => petColor(page)).not.toBeNull();
  await page.screenshot({ path: info.outputPath('pet-summer.png') });

  // Rain turns it a different colour, gradually rather than at once.
  const summer = await petColor(page);
  await setWeather(page, 'rain');
  await expect.poll(() => petColor(page)).not.toBe(summer);
  const easing = await petColor(page);
  await page.waitForTimeout(2500);
  const rain = await petColor(page);
  expect(rain).not.toBe(summer);
  expect(rain).not.toBe(easing);
  await page.screenshot({ path: info.outputPath('pet-rain.png') });

  // The quick slot puts it away and brings it back; the choice survives a reload.
  await page.keyboard.press('1');
  await expect(slot).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#note')).toHaveText('아기 카멜레온이 가방에서 쉬어요.');
  expect(await petColor(page)).toBeNull();
  await page.reload();
  await page.getByRole('button', { name: '카멜레온 마을' }).click();
  await expect(quick(page, 0)).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.deckoTest.get().pet)).toBe(false);
  await quick(page, 0).click();
  await expect(quick(page, 0)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#field canvas')).toBeFocused();
  await expect.poll(() => petColor(page)).not.toBeNull();
});
