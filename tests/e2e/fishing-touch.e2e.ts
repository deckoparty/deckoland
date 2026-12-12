import { expect, test } from '@playwright/test';
import { pickPlace } from './map-input';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

test('a phone tap can reel on the big bite without moving the quiet camera', async ({ page }, info) => {
  await page.goto('/?test');
  await expect(page.locator('#loading')).toBeHidden();
  await page.getByRole('button', { name: '전체 지도 열기' }).tap();
  await pickPlace(page, 'south', true);
  await page.waitForFunction(() => window.deckoTest.get().p.y > 1170 && window.deckoTest.get().route === 0, null, {
    timeout: 25_000,
  });
  const tray = page.getByRole('button', { name: '도구함', exact: true });
  await tray.tap();
  await page.getByRole('button', { name: '낚싯대', exact: true }).tap();
  await expect(page.locator('#trayToggle')).toHaveAccessibleName('도구함 (낚싯대)');
  await expect(page.locator('#toolTray')).toBeHidden();
  const water = await page.evaluate(() => {
    const { cam, scale } = window.deckoTest.get();
    return { x: (510 - cam!.x) * scale, y: (1350 - cam!.y) * scale };
  });
  await page.touchscreen.tap(water.x, water.y);
  await expect(page.locator('#actionLabel')).toHaveText('입질! 낚아채기', { timeout: 9000 });
  const before = await page.evaluate(() => ({ scale: window.deckoTest.get().scale, cam: window.deckoTest.get().cam }));
  await page.screenshot({ path: info.outputPath('fishing-phone.png'), animations: 'disabled' });
  await page.locator('#go').tap();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().fish)).toBe(1);
  const after = await page.evaluate(() => ({ scale: window.deckoTest.get().scale, cam: window.deckoTest.get().cam }));
  expect(after).toEqual(before);
});
