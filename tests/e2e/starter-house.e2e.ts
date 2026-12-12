import { expect, type Page, test } from '@playwright/test';

async function startFromTitle(page: Page): Promise<void> {
  await expect(page.locator('#title-start')).toBeFocused();
  await page.keyboard.press('Enter');
}

test('a narrow new solo arrival can choose a permanent house and a returning resident skips the setup', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&title');
  await startFromTitle(page);
  await expect(page.locator('#starter-house-field')).toBeHidden();
  await page.locator('#arrival-name').fill('솔잎');
  await page.locator('#arrival-next').click();
  await page.getByRole('radio', { name: '작은 마루집' }).check();
  const picks = page.locator('#starter-house-choices canvas');
  await expect(picks).toHaveCount(4);
  expect(
    await picks.evaluateAll((items) => new Set(items.map((item) => (item as HTMLCanvasElement).toDataURL())).size),
  ).toBe(4);
  await page.locator('#starter-house-field').screenshot({ path: info.outputPath('starter-house-previews.png') });
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  const savedStyle = () =>
    page.evaluate(() => {
      const entries = JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}') as Record<string, { id: string }>;
      const id = Object.values(entries)[0]?.id;
      return JSON.parse(localStorage.getItem(`deckoland-solo-${id}`) ?? '{}').homeStyle;
    });
  expect(await savedStyle()).toBe('porch');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomeTextures[0])).toMatch(/^home-porch-/);
  await page.reload();
  await startFromTitle(page);
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.locator('#starter-house-field')).toBeHidden();
  expect(await savedStyle()).toBe('porch');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomeTextures[0])).toMatch(/^home-porch-/);
});

test('leaving the starter choice untouched saves and renders the gable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&title');
  await startFromTitle(page);
  await page.locator('#arrival-name').fill('기본집 주민');
  await page.locator('#arrival-next').click();
  await expect(page.getByRole('radio', { name: '뾰족 지붕집' })).toBeChecked();
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  const persisted = await page.evaluate(() => {
    const rooms = JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}') as Record<string, { id: string }>;
    const { id } = Object.values(rooms)[0]!;
    return JSON.parse(localStorage.getItem(`deckoland-solo-${id}`) ?? '{}').homeStyle;
  });
  expect(persisted).toBe('gable');
  await page.reload();
  await startFromTitle(page);
  await expect(page.locator('#arrival')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomeTextures[0])).toMatch(/^home-gable-/);
});

test('two residents select different homes in the same shared village', async ({ page, browser }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro');
  await page.locator('#arrival-new').click();
  await page.locator('#world-name').fill('같이 사는 마을');
  await page.locator('#arrival-name').fill('첫 주민');
  await page.getByRole('radio', { name: '한쪽 지붕집' }).check();
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  const room = await page.evaluate(() => {
    const entries = JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}') as Record<string, { id: string }>;
    return Object.values(entries)[0]!.id;
  });
  const touch = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  try {
    const guest = await touch.newPage();
    let homes: readonly { slot: number; homeStyle?: string }[] = [];
    guest.on('websocket', (socket) => {
      socket.on('framereceived', ({ payload }) => {
        const frame = JSON.parse(String(payload));
        if (frame.type === 'welcome') homes = frame.world.homes;
      });
    });
    await guest.goto('/?test&intro');
    await guest.locator('#open-invite').tap();
    await guest.locator('#arrival-code').fill(room);
    await guest.locator('#arrival-join').tap();
    await guest.locator('#arrival-name').fill('둘째 주민');
    const split = guest.getByRole('radio', { name: '두 지붕집' });
    await split.tap();
    await expect(split).toBeChecked();
    await guest.locator('#world-submit').tap();
    await expect(guest.locator('#arrival')).toBeHidden();
    expect(homes.map(({ slot, homeStyle }) => [slot, homeStyle])).toEqual([
      [0, 'shed'],
      [1, 'split'],
    ]);
    await expect
      .poll(() => guest.evaluate(() => window.deckoTest.get().visibleHomeTextures.slice(0, 2)))
      .toEqual([expect.stringMatching(/^home-shed-/), expect.stringMatching(/^home-split-/)]);
  } finally {
    await touch.close();
  }
});
