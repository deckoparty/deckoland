import { expect, type Locator, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function fitsViewport(container: Locator) {
  await expect(container).toBeVisible();
  expect(
    await container.evaluate((e) => {
      const b = e.getBoundingClientRect();
      return (
        b.left >= 0 &&
        b.top >= 0 &&
        b.right <= innerWidth &&
        b.bottom <= innerHeight &&
        e.scrollWidth <= e.clientWidth + 1
      );
    }),
  ).toBe(true);
}

test('village panels fit portrait and landscape and the unified Decko panel preserves name and style', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro');
  await page.locator('#arrival-new').tap();
  await page.locator('#world-name').fill('여백 테스트');
  await page.locator('#arrival-name').fill('물결');
  await page.locator('#world-submit').tap();
  await expect(page.locator('#arrival')).toBeHidden();
  const drawer = page.locator('#drawer');
  const close = async () => {
    await page.locator('#closeModal').tap();
    await expect(drawer).toBeHidden();
  };
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    const open = async (button: string, panel: string) => {
      await page.locator(button).tap();
      await expect(page.locator(`[data-panel="${panel}"]`)).toBeVisible();
      await fitsViewport(drawer);
    };

    await open('#menuToggle', 'menu');
    await expect(page.locator('[data-panel="menu"] [data-go]')).toHaveCount(0);
    await page.locator('#myDecko').tap();
    await fitsViewport(drawer);
    if (height > width) {
      await page.locator('#profileName').fill('새 물결');
      await page.getByRole('button', { name: '이름 저장' }).tap();
      await expect(page.locator('#rename-status')).toHaveText('이름을 바꿨어요.');
    }
    await page.locator('#deckoStyleTab').tap();
    await expect(page.locator('#deckoStyleTab')).toBeFocused();
    await expect(page.locator('#deckoStyleTab')).toHaveAttribute('aria-pressed', 'true');
    await fitsViewport(drawer);
    await page.screenshot({ path: info.outputPath(`style-${width}.png`) });
    await page.locator('#deckoIdentityTab').tap();
    await expect(page.locator('#profileName')).toHaveValue('새 물결');
    await close();

    await page.locator('#menuToggle').tap();
    await open('#settings', 'settings');
    await close();
    await page.locator('#menuToggle').tap();
    await open('#residents', 'residents');
    await close();
    await open('#forecastButton', 'forecast');
    await close();
    await open('#mapButton', 'map');
    await fitsViewport(page.locator('#fullMap'));
    await expect(page.locator('.map-panel > :not(h2, canvas)')).toHaveCount(0);
    expect(await drawer.evaluate((d) => d.scrollHeight - d.clientHeight)).toBeLessThanOrEqual(1);
    await close();

    const slot = page.locator('#quickSlots [data-quick-slot="0"]');
    await slot.tap();
    await expect(slot).toHaveAttribute('aria-pressed', 'true');
    await expect(slot).toHaveCSS('background-color', 'rgb(224, 235, 210)');
    await expect(drawer).toBeHidden();
    await open('#islandBagButton', 'bag');
    const bounds = await page.locator('#bagSlots [data-quick-row]').evaluateAll((cells) => {
      const first = cells[0]!.getBoundingClientRect();
      return cells.every((cell) => {
        const b = cell.getBoundingClientRect();
        return Math.abs(b.width - b.height) < 1 && b.y === first.y;
      });
    });
    expect(bounds).toBe(true);
    await page.screenshot({ path: info.outputPath(`bag-${width}.png`) });
    await close();

    await page.locator('#chatToggle').tap();
    await fitsViewport(page.locator('#chat'));
    await expect(page.locator('#chatInput')).toBeFocused();
    await page.locator('#chatClose').tap();
  }
});
