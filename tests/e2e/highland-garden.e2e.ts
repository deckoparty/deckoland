import { expect, test } from '@playwright/test';
import { cellAt } from '../../src/shared/grid';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

test('walk uphill from the chart, rotate a slide on the high meadow and find it again on the chart', async ({
  page,
}, info) => {
  const id = '31'.repeat(16);
  // The v6 route around the spring reserves the row at y=-234.
  const spot = { x: 88, y: -306 };
  const index = cellAt(spot);
  const map = page.locator('#fullMap');
  const recipe = TERRAIN_PRESETS[1].recipe;
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, recipe }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '높은 정원' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({
          name: '산들',
          map: recipe,
          time: 'day',
          weather: 'clear',
          season: 'spring',
          pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, outdoor: { slide: 1 } },
        }),
      );
    },
    { id, recipe },
  );
  const visit = async () => {
    await page.reload();
    await page.getByRole('button', { name: '높은 정원', exact: true }).click();
    await expect(page.locator('#arrival')).toBeHidden();
    await page.keyboard.press('n');
    await expect(map).toBeFocused();
  };
  const patch = (point = spot) =>
    map.evaluate((c: HTMLCanvasElement, p) => {
      const bounds = window.deckoTest.bounds;
      const s = Math.min((c.width - 12) / bounds.w, (c.height - 12) / bounds.h);
      const x = (c.width - bounds.w * s) / 2 + (p.x - bounds.x) * s;
      const y = (c.height - bounds.h * s) / 2 + (p.y - bounds.y) * s;
      return [...c.getContext('2d')!.getImageData(x - 4, y - 11, 16, 21).data];
    }, point);
  await visit();
  // Sample open grass, well clear of shadows, stamps and paths. Let the
  // palette change with the season; the height must never recolour it.
  const samples = [
    { x: 120, y: 770 },
    { x: 120, y: 240 },
    { x: 120, y: -184 },
  ];
  // The waterfall preset's three sample coordinates are checked by terrain-v6.test.ts.
  const grass = await Promise.all(
    samples.map(async (p) => {
      const pixels = await patch(p);
      const center = (10 * 16 + 4) * 4;
      return pixels.slice(center, center + 3);
    }),
  );
  expect(grass[1]).toEqual(grass[0]);
  expect(grass[2]).toEqual(grass[0]);
  // Opening the chart at home both times keeps the player out of this sample.
  const before = await patch();
  await page.keyboard.press('ArrowDown');
  await expect(map).toHaveAttribute('aria-label', /^북쪽 숲/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#stopWalk')).toBeVisible();
  await page.waitForFunction(() => window.deckoTest.get().p.y < -260 && !window.deckoTest.get().route);
  await page.keyboard.press('q');
  await page.getByRole('button', { name: /^가방 \d+: 미끄럼틀/ }).click();
  const pointer = await page.evaluate(({ x, y }) => {
    const { cam, scale } = window.deckoTest.get();
    return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
  }, spot);
  await page.mouse.click(pointer.x, pointer.y);
  await expect(page.locator('#outdoorConfirm')).toBeEnabled();
  await page.keyboard.press('r');
  await expect(page.locator('#outdoorHint')).toContainText('동쪽');
  const placed = () => page.evaluate((i) => window.deckoTest.get().ground.outdoor?.[i], index);
  expect(await placed()).toBeUndefined();
  await page.screenshot({ path: info.outputPath('preview.png') });
  await page.click('#outdoorConfirm');
  await expect.poll(placed).toMatchObject({ id: 'slide', rotation: 1 });
  await page.screenshot({ path: info.outputPath('highland.png') });
  await visit();
  expect(await placed()).toMatchObject({ id: 'slide', rotation: 1 });
  expect(await patch()).not.toEqual(before);
});
