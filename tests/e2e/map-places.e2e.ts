import { expect, type Page, test } from '@playwright/test';
import { onMap, pickPlace } from './map-input';

// The full map names the two play spots on the west coast and walks the Decko to them.
// Choosing a place never teleports: the Decko arrives on foot and the action button waits there.

const seed = '12345678'.repeat(4);

async function openSolo(page: Page, id: string) {
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, seed }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '지도 마을' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map: { version: 3, seed }, coins: 5, time: 'day', weather: 'clear' }),
      );
    },
    { id, seed },
  );
  await page.reload();
  await page.getByRole('button', { name: '지도 마을' }).click();
  await expect(page.locator('#arrival')).toBeHidden();
}

async function enterShared(page: Page, name: string) {
  await page.fill('#arrival-name', name);
  await page.locator('[name="arrival-kind"][value="red"]').check();
  await page.click('#world-submit');
  await expect(page.locator('#arrival')).toBeHidden({ timeout: 12_000 });
}

/** Stands at the place and stops walking; `gap` is how close the route ends to it. */
async function walkedTo(page: Page, key: 'hut' | 'climb' | 'home', gap = 40) {
  await page.waitForFunction(
    ({ key, gap }) => {
      const { p, route } = window.deckoTest.get();
      const q = window.deckoTest.places[key]!;
      return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < gap;
    },
    { key, gap },
    { timeout: 60_000 },
  );
}

test('the directional pad selects a marker on the canvas, A walks there and B stops the walk', async ({ page }) => {
  await openSolo(page, '49'.repeat(16));
  await page.evaluate(() => {
    const pad = {
      connected: true,
      mapping: 'standard',
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.addEventListener('test-pad', (e) => {
      for (const [i, b] of pad.buttons.entries()) b.pressed = i === (e as CustomEvent<number>).detail;
    });
  });
  const press = (index: number) =>
    page.evaluate(async (button) => {
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      window.dispatchEvent(new CustomEvent('test-pad', { detail: button }));
      await frame();
      await frame();
      window.dispatchEvent(new CustomEvent('test-pad', { detail: -1 }));
      await frame();
    }, index);
  await page.click('#mapButton');
  const map = page.locator('#fullMap');
  await expect(map).toBeFocused();
  await press(13);
  await expect(map).toHaveAttribute('aria-label', /^북쪽 숲/);
  await press(0);
  await expect(map).toBeHidden();
  await expect(page.locator('#stopWalk')).toBeVisible();
  await press(1);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().route)).toBe(0);
  expect(await page.evaluate(() => window.deckoTest.get().p.y)).toBeGreaterThan(-200);
});

test('the map offers the snake hut and the acorn tree, and choosing one walks the Decko there', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await openSolo(page, '3a9f0000000000000000000000000001');
  await page.click('#mapButton');
  const map = page.locator('#fullMap');
  await expect(map).toBeVisible();
  await expect(page.locator('.map-panel :is(nav,button,[data-go])')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('map-places.png'), animations: 'disabled' });

  // Tap the hut itself; entry is available only once the Decko stands there.
  await pickPlace(page, 'hut');
  await expect(page.locator('#drawer')).toBeHidden();
  await walkedTo(page, 'hut');
  await expect(page.locator('#actionLabel')).toHaveText('오두막 들어가기');

  // The name drawn on the map is a destination too: the tree's name sits to the right of its marker.
  await page.click('#mapButton');
  await expect(map).toBeVisible();
  const tree = await onMap(page, 'climb', 40, -3);
  await map.click({ position: tree });
  await expect(page.locator('#drawer')).toBeHidden();
  await walkedTo(page, 'climb');
  await expect(page.locator('#actionLabel')).toHaveText('다람이에게 말 걸기');
});

test('a shared village keeps the tree on the map and the hut closed', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto('/?test&intro');
  await page.click('#arrival-new');
  await page.fill('#world-name', '공유 지도 마을');
  await enterShared(page, '풀잎');
  await page.click('#mapButton');
  await expect(page.locator('#fullMap')).toBeVisible();
  await page.screenshot({ path: info.outputPath('map-places-shared.png'), animations: 'disabled' });

  // The hut's name stays on the map as an explanation, and clicking it sends nobody to a shut door.
  const hut = await onMap(page, 'hut', 0, -18);
  await page.locator('#fullMap').click({ position: hut });
  await expect(page.locator('#drawer')).toBeVisible();

  await pickPlace(page, 'climb');
  await expect(page.locator('#drawer')).toBeHidden();
  await walkedTo(page, 'climb');
  await expect(page.locator('#actionLabel')).toHaveText('다람이에게 말 걸기');
});

test('the second resident can tap their own door beside the acorn tree and has a separate walk', async ({
  page,
  browser,
}, info) => {
  await page.goto('/?test&intro');
  await page.click('#arrival-new');
  await page.fill('#world-name', '산책 마을');
  await enterShared(page, '봄비');
  const room = await page.evaluate(() => window.deckoTest.get().activeRoom);
  await page.click('#mapButton');
  await pickPlace(page, 'farm');
  await expect(page.locator('#note')).toContainText('유채나비', { timeout: 15_000 });

  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    await guest.goto('/?test&intro');
    await guest.click('#open-invite');
    await guest.fill('#arrival-code', room);
    await guest.click('#arrival-join');
    await enterShared(guest, '솔잎');
    expect(await guest.evaluate(() => window.deckoTest.get().slot)).toBe(1);
    await guest.locator('#mapButton').tap();
    expect(await guest.evaluate(() => window.deckoTest.get().butterflies.met)).toBe(0);
    await pickPlace(guest, 'climb', true);
    await walkedTo(guest, 'climb');
    await guest.locator('#mapButton').tap();
    await guest.screenshot({ path: info.outputPath('second-door.png'), animations: 'disabled' });
    const door = await onMap(guest, 'home', 0, 1);
    await guest.locator('#fullMap').tap({ position: door });
    await walkedTo(guest, 'home');
    await expect(guest.locator('#actionLabel')).toHaveText('집에 들어가기');
  } finally {
    await guest.close();
  }

  await page.goto('/?test&intro');
  await page.getByRole('button', { name: /산책 마을/ }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  await page.click('#mapButton');
  expect(await page.evaluate(() => window.deckoTest.get().butterflies.met)).toBe(1);
});
