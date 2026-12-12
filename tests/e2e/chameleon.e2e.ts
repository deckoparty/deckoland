import { expect, type Page, test } from '@playwright/test';

const quick = (page: Page, i: number) => page.locator(`#quickSlots [data-quick-slot="${i}"]`);
const petColor = (page: Page) => page.evaluate(() => window.deckoTest.avatar()?.pet ?? null);

async function setWeather(page: Page, weather: string): Promise<void> {
  await page.click('#menuToggle');
  await page.click('#settings');
  await page.locator(`#set-weather [value="${weather}"]`).click();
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

async function openShopWithFunds(page: Page, id: string, grid: boolean): Promise<void> {
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, grid }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '카멜레온 상점' } }));
      const pocket = {
        seeds: 12,
        saplings: 1,
        benches: 1,
        mats: 1,
        flowers: 1,
        fences: 1,
        hoes: 1,
        rods: 1,
        pathKits: 1,
      };
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({
          name: '덱코',
          pocket,
          coins: 64,
          ...(grid ? { map: { version: 2, seed: '12345678'.repeat(4) } } : {}),
        }),
      );
      localStorage.setItem(`slots:${id}:0`, JSON.stringify({ items: ['hoe', 'rod', 'path', 'bench', 'fence'] }));
    },
    { id, grid },
  );
  await page.reload();
  await page.getByRole('button', { name: '카멜레온 상점' }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  const shop = await page.evaluate(() => window.deckoTest.places.shop!);
  expect(await page.evaluate((point) => window.deckoTest.go(point), shop)).toBe(true);
  await page.waitForFunction(
    ({ x, y }) => {
      const { route, p } = window.deckoTest.get();
      return route === 0 && Math.hypot(x - p.x, y - p.y) < 8;
    },
    shop,
    { timeout: 30_000 },
  );
  await page.keyboard.press('e');
  await expect(page.getByRole('dialog', { name: '상점' })).toBeVisible();
}

test('a bought pet stays reachable from the touch bag with five filled shortcuts, without changing its slot', async ({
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
    await openShopWithFunds(page, 'ab'.repeat(16), true);
    await page.locator('#shopItems [value="chameleon"]').tap();
    await page.getByRole('button', { name: '아기 카멜레온 40코인에 사기' }).tap();
    await expect(page.locator('#shopCoins')).toHaveText('24');
    await page.locator('#closeModal').tap();
    await expect.poll(() => petColor(page)).not.toBeNull();
    const before = await page
      .locator('#quickSlots [data-quick-slot]')
      .evaluateAll((items) => items.map((node) => node.getAttribute('aria-label')));
    expect(before).toHaveLength(5);
    expect(before.every((text) => text && !/비어 있음|카멜레온/.test(text))).toBe(true);
    const tray = page.locator('#trayToggle');
    const anchor = await tray.boundingBox();
    await expect(page.locator('#islandBagButton')).toBeHidden();
    await expect(quick(page, 0)).toBeHidden();
    await tray.tap();
    await expect(page.locator('#quickSlots button:visible')).toHaveCount(5);
    await expect(page.locator('#toolTray')).toBeInViewport({ ratio: 1 });
    await quick(page, 0).tap();
    await expect(tray).toHaveAccessibleName('도구함 (괭이)');
    await expect(quick(page, 0)).toBeHidden();
    expect(await tray.boundingBox()).toEqual(anchor);
    await tray.tap();
    await quick(page, 0).tap();
    await expect(tray).toHaveAccessibleName('도구함');
    await tray.tap();
    await page.locator('#islandBagButton').tap();
    await expect(page.locator('#bagPetAction')).toBeHidden();
    const bagPet = page.getByRole('button', { name: /가방 \d+: 아기 카멜레온/ });
    await bagPet.tap();
    expect(await page.evaluate(() => window.deckoTest.get().pet)).toBe(true);
    await page.getByRole('button', { name: '가방에서 쉬기' }).tap();
    await expect.poll(() => petColor(page)).toBeNull();
    await tray.tap();
    await page.locator('#islandBagButton').tap();
    await bagPet.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: '함께 다니기' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => petColor(page)).not.toBeNull();
    expect(
      await page
        .locator('#quickSlots [data-quick-slot]')
        .evaluateAll((items) => items.map((node) => node.getAttribute('aria-label'))),
    ).toEqual(before);
  } finally {
    await phone.close();
  }
});

test('the legacy bag keeps its layout and can put away a pet bought in the normal shop', async ({ page }) => {
  await openShopWithFunds(page, 'ac'.repeat(16), false);
  await page.locator('#shopItems [value="chameleon"]').click();
  await page.getByRole('button', { name: '아기 카멜레온 40코인에 사기' }).click();
  await expect(page.locator('#shopCoins')).toHaveText('24');
  await page.locator('#closeModal').click();
  await expect.poll(() => petColor(page)).not.toBeNull();
  await page.keyboard.press('q');
  await expect(page.locator('#bagSlots')).toBeHidden();
  const pet = page.locator('#bagChameleon');
  await expect(pet).toHaveAttribute('aria-pressed', 'true');
  await pet.click();
  await expect.poll(() => petColor(page)).toBeNull();
  await page.keyboard.press('q');
  await expect(pet).toHaveAttribute('aria-pressed', 'false');
  await pet.click();
  await expect.poll(() => petColor(page)).not.toBeNull();
});
