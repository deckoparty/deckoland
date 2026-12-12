import { expect, type Page, test } from '@playwright/test';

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
async function walkedTo(page: Page, key: 'hut' | 'climb', gap = 40) {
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

/** Where the map draws a place's name, in the page's own pixels, so a click lands on the text. */
async function nameOnMap(page: Page, key: 'hut' | 'climb', dx: number, dy: number) {
  return page.locator('#fullMap').evaluate(
    (canvas: HTMLCanvasElement, { key, dx, dy }) => {
      const bounds = window.deckoTest.bounds;
      const q = window.deckoTest.places[key]!;
      const scale = Math.min((canvas.width - 12) / bounds.w, (canvas.height - 12) / bounds.h);
      const x = (canvas.width - bounds.w * scale) / 2 + (q.x - bounds.x) * scale + dx;
      const y = (canvas.height - bounds.h * scale) / 2 + (q.y - bounds.y) * scale + dy;
      return { x: (x * canvas.clientWidth) / canvas.width, y: (y * canvas.clientHeight) / canvas.height };
    },
    { key, dx, dy },
  );
}

test('the map offers the snake hut and the acorn tree, and choosing one walks the Decko there', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await openSolo(page, '3a9f0000000000000000000000000001');
  await page.click('#mapButton');
  const map = page.locator('#fullMap');
  await expect(map).toBeVisible();
  await expect(page.locator('[data-panel="map"] [data-go]:visible')).toHaveCount(8);
  await expect(page.locator('[data-panel="map"] [data-go="hut"]')).toHaveText('뱀 오두막');
  await expect(page.locator('[data-panel="map"] [data-go="climb"]')).toHaveText('도토리나무');
  await page.screenshot({ path: info.outputPath('map-places.png'), animations: 'disabled' });

  // The list walks to the door; the action button appears only once the Decko stands there.
  await page.locator('[data-panel="map"] [data-go="hut"]').click();
  await expect(page.locator('#drawer')).toBeHidden();
  await walkedTo(page, 'hut');
  await expect(page.locator('#actionLabel')).toHaveText('오두막 들어가기');

  // The name drawn on the map is a destination too: the tree's name sits to the right of its marker.
  await page.click('#mapButton');
  await expect(map).toBeVisible();
  const tree = await nameOnMap(page, 'climb', 40, -3);
  await map.click({ position: tree });
  await expect(page.locator('#drawer')).toBeHidden();
  await walkedTo(page, 'climb');
  await expect(page.locator('#actionLabel')).toHaveText('다람이에게 말 걸기');
});

test('a shared village keeps the tree on the map and leaves the shut hut off the list', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto('/?test&intro');
  await page.click('#arrival-new');
  await page.fill('#world-name', '공유 지도 마을');
  await enterShared(page, '풀잎');
  await page.click('#mapButton');
  await expect(page.locator('[data-panel="map"] [data-go]:visible')).toHaveCount(7);
  await expect(page.locator('[data-panel="map"] [data-go="hut"]')).toBeHidden();
  await expect(page.locator('[data-panel="map"] [data-go="climb"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('map-places-shared.png'), animations: 'disabled' });

  // The hut's name stays on the map as an explanation, and clicking it sends nobody to a shut door.
  const hut = await nameOnMap(page, 'hut', 0, -18);
  await page.locator('#fullMap').click({ position: hut });
  await expect(page.locator('#drawer')).toBeVisible();

  await page.locator('[data-panel="map"] [data-go="climb"]').click();
  await expect(page.locator('#drawer')).toBeHidden();
  await walkedTo(page, 'climb');
  await expect(page.locator('#actionLabel')).toHaveText('다람이에게 말 걸기');
});
