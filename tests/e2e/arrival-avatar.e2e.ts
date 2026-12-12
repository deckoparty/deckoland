import { expect, type Page, test } from '@playwright/test';

const sizes = [
  ['compact-phone', 320, 568, true],
  ['phone', 390, 844, true],
  ['landscape-phone', 844, 390, true],
  ['desktop-app', 400, 640, false],
  ['wide', 1440, 900, false],
] as const;

async function assertFits(page: Page, avatarOnly = true): Promise<void> {
  const measure = () =>
    page.locator('#arrival').evaluate((dialog) => {
      const card = dialog.querySelector('.arrival-content')!;
      const preview = dialog.querySelector('.setup-preview')!.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      const screen = dialog.getBoundingClientRect();
      return {
        fits:
          bounds.top >= screen.top &&
          bounds.bottom <= screen.bottom &&
          bounds.left >= screen.left &&
          bounds.right <= screen.right &&
          card.scrollWidth <= card.clientWidth + 1,
        preview: preview.height,
        pageScroll: document.scrollingElement?.scrollTop ?? 0,
      };
    });
  await expect.poll(async () => (await measure()).fits, { timeout: 3000 }).toBe(true);
  const result = await measure();
  if (avatarOnly) expect(result.preview).toBeGreaterThan(60);
  expect(result.pageScroll).toBe(0);
}

for (const [id, width, height, touch] of sizes) {
  test(`the two actual arrival scenes fit ${id}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height },
      ...(touch ? { isMobile: true, hasTouch: true } : {}),
      reducedMotion: 'reduce',
    });
    try {
      const page = await context.newPage();
      await page.goto(`/?test&title${id === 'desktop-app' ? '&app' : ''}`);
      await expect(page.locator('#title-start')).toBeFocused();
      await page.locator('#title-start').press('Enter');
      const avatar = page.locator('#arrival[data-setup-step="avatar"]');
      await expect(avatar).toBeVisible();
      const name = avatar.locator('#arrival-name');
      await expect(avatar.locator('#world-name')).toBeHidden();
      if (touch) await expect(name).not.toBeFocused();
      await name.fill('하늬');
      await expect(avatar.locator('#setup-caption')).toHaveText('하늬');
      const color = avatar.getByRole('radio', { name: '바다', exact: true });
      if (touch) await color.tap();
      else await color.check();
      await expect(color).toBeChecked();
      await assertFits(page);
      if (process.env.DECKO_ARRIVAL_CAPTURES)
        await page.screenshot({ path: `${process.env.DECKO_ARRIVAL_CAPTURES}/${id}-avatar.png` });

      if (id === 'compact-phone') {
        // Chromium does not show an OS keyboard. Reproduce its shorter visual viewport
        // while the real nickname input is focused; no document-level scrolling.
        await name.focus();
        await page.setViewportSize({ width, height: 305 });
        await expect(name).toBeInViewport();
        await assertFits(page);
        await avatar.locator('#arrival-next').scrollIntoViewIfNeeded();
        await expect(avatar.locator('#arrival-next')).toBeInViewport();
        await page.setViewportSize({ width, height });
      }
      await avatar.locator('#arrival-next').click();
      const village = page.locator('#arrival[data-setup-step="village"]');
      await expect(village).toBeVisible();
      const maps = village.locator('#arrival-terrains canvas');
      await expect(maps).toHaveCount(4);
      expect(
        new Set(await maps.evaluateAll((canvases) => canvases.map((c) => (c as HTMLCanvasElement).toDataURL()))).size,
      ).toBe(4);
      await expect(village.locator('#arrival-name')).toBeHidden();
      await expect(village.getByRole('group', { name: '살고 싶은 섬' })).toBeInViewport();
      await expect(page.locator('#arrival details, #arrival summary')).toHaveCount(0);
      const nextIsland = village.getByRole('radio', { name: '폭포가 흐르는 섬', exact: true });
      if (touch) await nextIsland.tap();
      else await nextIsland.check();
      await expect(nextIsland).toBeChecked();
      await village.locator('#world-name').fill('모래별 마을');
      await expect(village.locator('#setup-caption')).toHaveText('폭포가 흐르는 섬');
      await assertFits(page, false);
      await expect(village.getByText('곶이 뻗은 섬', { exact: true })).toBeInViewport({ ratio: 1 });
      if (process.env.DECKO_ARRIVAL_CAPTURES)
        await page.screenshot({ path: `${process.env.DECKO_ARRIVAL_CAPTURES}/${id}-village.png` });
      await village.locator('#arrival-avatar-back').click();
      await expect(avatar.locator('#arrival-name')).toHaveValue('하늬');
      await expect(color).toBeChecked();
      await avatar.locator('#arrival-next').click();
      await village.locator('#world-submit').click();
      await expect(page.locator('#arrival')).toBeHidden();
      const saved = await page.evaluate(() => {
        const data = JSON.parse(localStorage.getItem('deckoland-worlds') || '{}');
        const world = Object.values(data)[0] as { id: string; title: string };
        const state = JSON.parse(localStorage.getItem(`deckoland-solo-${world.id}`) || '{}');
        return { title: world.title, name: state.name, color: state.color };
      });
      expect(saved).toEqual({ title: '모래별 마을', name: '하늬', color: '#557cca' });
    } finally {
      await context.close();
    }
  });
}

test('gamepad can select a color, advance, and return without losing the selection', async ({ page }) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 }));
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ connected: true, mapping: 'standard', buttons, axes: [0, 0] }],
    });
    Object.defineProperty(window, 'arrivalPad', {
      value: (index: number, down: boolean) => {
        buttons[index]!.pressed = down;
      },
    });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&title');
  await expect(page.locator('#title-start')).toBeFocused();
  await page.keyboard.press('Enter');
  const avatar = page.locator('#arrival[data-setup-step="avatar"]');
  await avatar.locator('#arrival-name').fill('하늬');
  const color = avatar.getByRole('radio', { name: '바다', exact: true });
  const press = async (n: number) => {
    await page.evaluate(async (n) => {
      const pad = (window as unknown as { arrivalPad(i: number, value: boolean): void }).arrivalPad;
      const frame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      pad(n, true);
      await frame();
      pad(n, false);
      await frame();
    }, n);
  };
  await avatar.getByRole('radio', { name: '새잎', exact: true }).focus();
  await press(15);
  await expect(color).toBeFocused();
  await press(0);
  await expect(color).toBeChecked();
  await avatar.locator('#arrival-next').focus();
  await press(0);
  await expect(page.locator('#arrival[data-setup-step="village"]')).toBeVisible();
  const options = page.locator('#arrival-terrains input');
  await options.first().focus();
  await press(15);
  await expect(options.nth(1)).toBeChecked();
  await expect(options.nth(1)).toBeFocused();
  const houses = page.locator('#starter-house-choices input');
  await houses.first().focus();
  await press(15);
  await expect(houses.nth(1)).toBeChecked();
  await expect(houses.nth(1)).toBeFocused();
  await press(1);
  await expect(avatar).toBeVisible();
  await expect(color).toBeChecked();
  await avatar.locator('#arrival-next').focus();
  await press(0);
  await expect(houses.nth(1)).toBeChecked();
});
