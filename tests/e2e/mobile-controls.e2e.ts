import { expect, type Locator, type Page, test } from '@playwright/test';

async function target(button: Locator) {
  await expect(button).toBeVisible();
  return button.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    const topmost = document.elementFromPoint(x + width / 2, y + height / 2);
    return { x, y, width, height, hit: el.contains(topmost) };
  });
}

async function startVillage(page: Page, app = false) {
  await page.goto(`/?test&title${app ? '&app' : ''}`);
  await page.locator('#title-start').click();
  await page.locator('#arrival-name').fill('하늬');
  await page.locator('#arrival-next').click();
  await page.locator('#world-name').fill('모래별');
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
}

for (const height of [360, 640]) {
  test(`compact dock stays accessible with the tool picker open at 400×${height}`, async ({ page }) => {
    await page.setViewportSize({ width: 400, height });
    await startVillage(page, true);
    await page.locator('#appSettingsButton').click();
    const close = await target(page.locator('#appSettingsClose'));
    expect(close.height).toBeGreaterThanOrEqual(44);
    expect(close.width).toBeGreaterThanOrEqual(44);
    expect(close.hit).toBe(true);
    await page.locator('#appSettingsClose').click();
    await page.locator('#app-village').click();

    const buttons = ['#dockTools', '#dockBag', '#dockMap', '#dockApps'].map((selector) => page.locator(selector));
    const before = await Promise.all(buttons.map(target));
    await page.locator('#dockTools').click();
    const picker = page.locator('#toolPick');
    await expect(picker).toBeVisible();
    const pickerBox = (await picker.boundingBox())!;
    expect(pickerBox.x).toBeGreaterThanOrEqual(0);
    expect(pickerBox.x + pickerBox.width).toBeLessThanOrEqual(400);
    expect(pickerBox.y + pickerBox.height).toBeLessThan(Math.min(...before.map((box) => box.y)));
    const after = await Promise.all(buttons.map(target));
    expect(after).toEqual(before);
    for (const box of after) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.hit).toBe(true);
    }
    await page.locator('#dockMap').click();
    await expect(page.locator('[data-panel="map"]')).toBeVisible();
  });
}

test('mobile profile and its navigation stay inside the drawer at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await startVillage(page);
  await page.locator('#menuToggle').click();
  const world = await target(page.locator('#currentWorld'));
  expect(world.height).toBeGreaterThanOrEqual(44);
  await page.locator('#myDecko').click();
  const back = await target(page.locator('#menuBack'));
  expect(back.width).toBeGreaterThanOrEqual(44);
  const panel = page.locator('#drawer .panel #deckoIdentityPanel');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.locator('#profileName').fill('작은 화면 덱코');
  await panel.getByRole('button', { name: '이름 저장' }).click();
  await expect(page.locator('#rename-status')).not.toBeEmpty();
  await page.locator('#menuBack').click();
  await expect(page.locator('[data-panel="menu"]')).toBeVisible();
});

test('the narrow forecast button never sits underneath the wallet', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await startVillage(page);
  const forecast = page.locator('#forecastButton');
  const coins = page.locator('#coinChip');
  const assertSeparate = async () => {
    const weather = await target(forecast);
    const wallet = (await coins.boundingBox())!;
    expect(weather.x + weather.width + 4).toBeLessThanOrEqual(wallet.x);
    expect(weather.hit).toBe(true);
  };
  await assertSeparate();

  // Keep an uncommon long wallet and the widest readout stable while the test
  // samples it, independent of the world's periodic HUD repaint.
  const separation = await page.evaluate(() => {
    document.querySelector('#coinCount')!.textContent = '99999';
    document.querySelector('#where')!.textContent = '마을 선착장';
    document.querySelector('#weatherLabel')!.textContent = '비가 내림';
    document.querySelector('#seasonLabel')!.textContent = '겨울 28일';
    const weather = document.querySelector('#forecastButton')!;
    const wallet = document.querySelector('#coinChip')!;
    const rect = weather.getBoundingClientRect();
    const right = rect.right - 4;
    const top = rect.top + rect.height / 2;
    return {
      gap: wallet.getBoundingClientRect().left - rect.right,
      contentsFit: weather.scrollWidth <= weather.clientWidth + 1,
      rightEdgeClickable: weather.contains(document.elementFromPoint(right, top)),
    };
  });
  expect(separation.gap).toBeGreaterThanOrEqual(4);
  expect(separation.contentsFit).toBe(true);
  expect(separation.rightEdgeClickable).toBe(true);
  await forecast.click();
  await expect(page.locator('[data-panel="forecast"]')).toBeVisible();
});
