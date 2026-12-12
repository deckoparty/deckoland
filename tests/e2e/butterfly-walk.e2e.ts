import { expect, test } from '@playwright/test';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { pickPlace } from './map-input';

test('a walk can be interrupted, resumed across visits and finished by walking home', async ({ page }, info) => {
  test.setTimeout(100_000);
  const id = '66'.repeat(16);
  const other = '77'.repeat(16);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?test&intro');
  await page.clock.setFixedTime(new Date('2026-10-01T03:00:00Z'));
  await page.evaluate(
    ({ id, other, map }) => {
      localStorage.setItem(
        'deckoland-worlds',
        JSON.stringify({
          [id]: { id, mode: 'solo', title: '나비섬' },
          [other]: { id: other, mode: 'solo', title: '구름섬' },
        }),
      );
      for (const key of [id, other])
        localStorage.setItem(
          `deckoland-solo-${key}`,
          JSON.stringify({ map, name: '새싹', coins: 17, time: 'day', weather: 'clear' }),
        );
    },
    { id, other, map: TERRAIN_PRESETS[1].recipe },
  );
  const visit = async (name: string) => {
    await page.reload();
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('#arrival')).toBeHidden();
  };
  const map = async (count: number) => {
    await page.click('#mapButton');
    await expect(page.locator('#fullMap')).toBeVisible();
    expect(await page.evaluate(() => window.deckoTest.get().butterflies.met)).toBe((1 << count) - 1);
  };
  const go = (key: string) => pickPlace(page, key);
  const note = page.locator('#note');
  await visit('나비섬');
  await map(0);
  await go('shop');
  await expect(page.locator('#walkingTo')).toHaveText('상점');
  await page.click('#stopWalk');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().route)).toBe(0);
  expect(await page.evaluate(() => window.deckoTest.get().p.x)).toBeLessThan(1000);
  await map(0);
  await go('farm');
  await expect(note).toContainText('유채나비', { timeout: 12_000 });
  const toast = await note.boundingBox();
  const preview = (await page.locator('#mapButton').boundingBox())!;
  expect(toast!.y).toBeGreaterThan(preview.y + preview.height);
  await visit('구름섬');
  await map(0);
  await visit('나비섬');
  await map(1);
  await go('trail');
  await expect(note).toContainText('꽃잎나비', { timeout: 20_000 });
  await map(2);
  await go('south');
  await expect(note).toContainText('세 마리', { timeout: 22_000 });
  await map(3);
  expect(await page.evaluate(() => window.deckoTest.get().butterflies.homeDay)).toBeNull();
  await go('home');
  await expect(note).toContainText('창가', { timeout: 16_000 });
  await map(3);
  expect(await page.evaluate(() => window.deckoTest.get().butterflies.homeDay)).toEqual(expect.any(Number));
  await expect(page.locator('.map-panel :is(nav,button)')).toHaveCount(0);
  await expect(page.locator('#wallet')).toHaveText('17');
  await page.screenshot({ path: info.outputPath('walk-home.png'), animations: 'disabled' });
});
