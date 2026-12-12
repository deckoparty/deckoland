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

    const action = await target(page.locator('#go'));
    await expect(page.locator('#appGrowth')).toBeVisible();
    const status = (await page.locator('#appGrowth').boundingBox())!;
    expect(status.y + status.height).toBeLessThan(action.y);
    expect(action.hit).toBe(true);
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

test('a full tool tray opens sideways and leaves the action usable @smoke', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro');
  await page.waitForFunction(() => document.getElementById('loading')!.hidden);
  await page.evaluate(() => {
    const id = '875a'.repeat(8);
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title: '솔바람섬', mode: 'solo' } }));
    localStorage.setItem(
      `deckoland-solo-${id}`,
      JSON.stringify({
        name: '여울',
        map: { version: 4, seed: 'e9553817880e93a3b5c1113df5d3a0f5', family: 'inlet' },
        pocket: { seeds: 12, saplings: 2, benches: 2, mats: 1, rods: 1, hoes: 1, pathKits: 1, fences: 4 },
      }),
    );
    localStorage.setItem(`slots:${id}:0`, JSON.stringify({ items: ['hoe', 'rod', 'path', 'fence', 'tree'] }));
  });
  await page.reload();
  await page.getByRole('button', { name: '솔바람섬' }).click();
  const tray = page.locator('#toolTray');
  const toggle = page.locator('#trayToggle');
  const go = page.locator('#go');
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(tray).toBeHidden();
    const anchor = await target(toggle);
    const action = await target(go);
    await toggle.click();
    await expect(tray.locator('button:visible')).toHaveCount(6);
    let left = 0;
    for (const button of await tray.locator('button:visible').all()) {
      const box = await target(button);
      expect(box.hit).toBe(true);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(left);
      expect(box.y + box.height / 2).toBe(anchor.y + anchor.height / 2);
      left = box.x + box.width;
    }
    expect(left).toBeLessThanOrEqual(anchor.x);
    expect(await target(toggle)).toEqual(anchor);
    expect(await target(go)).toEqual(action);
    expect(action.hit).toBe(true);
    expect(action.y + action.height).toBeLessThan((await tray.boundingBox())!.y);
    await page.screenshot({ path: info.outputPath(`tools-${width}.png`) });
    await go.click();
    await expect(page.locator('#focusRoom')).toBeVisible();
    await page.locator('#focus').click();
    await expect(tray).toBeHidden();
  }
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
  const map = page.getByRole('button', { name: '전체 지도 열기' });
  await expect(map).toHaveText('');
  const preview = await target(map);
  const action = await target(page.locator('#go'));
  expect(preview.y + preview.height).toBeLessThan(action.y);
  expect(preview.hit && action.hit).toBe(true);
  const status = page.getByRole('group', { name: '내 덱코 상태' });
  await expect(status).toBeInViewport({ ratio: 1 });
  await expect(status.getByRole('meter', { name: '애정도' })).toHaveAttribute('aria-valuenow', '50');
  await expect(status.getByRole('meter', { name: '포만감' })).toHaveAttribute('aria-valuenow', '70');
  await expect(status.getByRole('progressbar', { name: '경험치' })).toHaveAttribute('aria-valuenow', '0');
  const box = (await status.boundingBox())!;
  const menu = await target(page.locator('#menuToggle'));
  expect(box.y).toBe(menu.y);
  expect(box.x + box.width).toBeLessThan(menu.x);
  expect(preview.y).toBe(menu.y);
  expect(box.x + box.width).toBeLessThanOrEqual(preview.x);
  for (const button of [preview, menu, action, await target(page.locator('#chatToggle'))]) {
    expect(button.width).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator('#quickSlots button:visible')).toHaveCount(0);
  const toggle = page.locator('#trayToggle');
  const anchor = await target(toggle);
  await expect(page.locator('#islandBagButton')).toBeHidden();
  await toggle.click();
  const bag = await target(page.locator('#islandBagButton'));
  expect(bag.x + bag.width).toBeLessThanOrEqual(anchor.x);
  expect(bag.y + bag.height / 2).toBe(anchor.y + anchor.height / 2);
  expect(bag.y).toBeGreaterThan(action.y + action.height);
  expect(await target(toggle)).toEqual(anchor);
  expect(await target(page.locator('#go'))).toEqual(action);
  await toggle.click();
  await expect(page.locator('#toolTray')).toBeHidden();
  expect(await page.evaluate(() => document.elementFromPoint(80, 530)?.tagName)).toBe('CANVAS');
  await expect(page.locator('.world-shortcuts kbd')).toHaveCount(0);
  expect(menu.hit).toBe(true);

  // Keep an uncommon long wallet and the widest readout stable while the test
  // samples it, independent of the world's periodic HUD repaint.
  const separation = await page.evaluate(() => {
    document.querySelector('#coinCount')!.textContent = '99999';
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

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [1280, 800],
] as const) {
  test(`HUD shows just weather and the date at ${width}px, while the sky conveys time`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-06-02T03:00:00Z'));
    await startVillage(page);
    if (width === 390) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--safe-top', '47px');
        document.documentElement.style.setProperty('--safe-bottom', '34px');
      });
    }
    const forecast = page.locator('#forecastButton');
    const skyColor = () =>
      page.locator('#weather').evaluate((canvas: HTMLCanvasElement) => {
        const ctx = canvas.getContext('2d')!;
        return Array.from(ctx.getImageData(Math.round(canvas.width / 2), Math.round(canvas.height / 2), 1, 1).data);
      });
    const setSky = async (time: 'day' | 'night') => {
      await page.locator('#menuToggle').click();
      await page.locator('#settings').click();
      await page.locator('#set-weather [value="clear"]').click();
      await page.locator(`#set-time [value="${time}"]`).click();
      await page.locator('#closeModal').click();
      await expect(page.locator('#stage')).toHaveAttribute('data-time', time);
    };

    await setSky('day');
    await expect(forecast).toHaveText(/^\s*(봄|여름|가을|겨울) \d+일\s*$/);
    await expect(forecast).toHaveAccessibleName(/^(봄|여름|가을|겨울) \d+일, 맑음\. 일주일 날씨 예보 열기$/);
    await expect(page.locator('#weatherIcon')).toHaveAttribute('data-wx', 'clear');
    await expect(forecast.locator('[title]')).toHaveCount(0);
    expect(await forecast.getAttribute('title')).toBeNull();
    expect((await target(forecast)).height).toBeGreaterThanOrEqual(44);
    expect((await target(forecast)).y).toBeGreaterThanOrEqual(width === 390 ? 47 : 0);
    await expect(page.locator('#mapButton svg')).toBeVisible({ visible: width !== 1280 });
    await expect(page.locator('#miniMap')).toBeVisible({ visible: width === 1280 });
    if (width === 844) {
      const preview = await target(page.locator('#mapButton'));
      expect(preview.y).toEqual((await target(page.locator('#menuToggle'))).y);
      expect(preview.hit).toBe(true);
    }
    const dateLabel = (await forecast.textContent())!.trim();
    const dayColor = await skyColor();
    await page.screenshot({ path: info.outputPath('day.png') });

    await setSky('night');
    await expect(forecast).toHaveText(dateLabel);
    await expect(forecast).toHaveAccessibleName(/맑음\. 일주일 날씨 예보 열기$/);
    await expect(page.locator('#weatherIcon')).toHaveAttribute('data-wx', 'moon');
    const nightColor = await skyColor();
    expect(nightColor[3]!).toBeGreaterThan(dayColor[3]! + 25);
    await page.screenshot({ path: info.outputPath('night.png') });

    await forecast.click();
    await expect(page.locator('#forecastDays li')).toHaveCount(7);
  });
}
