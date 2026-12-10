import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('preset color takes one tap and the optional color picker retains exact shades', async ({ page }, info) => {
  await page.goto('/?test&intro');
  await page.locator('#arrival-new').tap();
  await page.locator('#world-name').fill('귤나무 섬');
  await page.locator('#arrival-name').fill('귤이');

  const palette = page.locator('#arrival-color');
  const picker = page.locator('#arrival-color-custom');
  const portrait = page.locator('#arrival-avatars canvas').first();
  const before = await portrait.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await expect(picker).toBeHidden();
  await palette.getByRole('radio', { name: '귤' }).tap();
  await expect(palette.getByRole('radio', { name: '귤' })).toBeChecked();
  expect(await portrait.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toEqual(before);
  await palette.getByRole('radio', { name: '귤' }).press('ArrowRight');
  await expect(palette.getByRole('radio', { name: '새잎' })).toBeChecked();
  await page.screenshot({ path: info.outputPath('quick-colors-phone.png'), animations: 'disabled' });

  await palette.getByText('직접 고르기', { exact: true }).tap();
  await expect(picker).toBeVisible();
  await picker.fill('#2a7c6c');
  await expect(palette.locator('legend')).toContainText('내 색');
  await expect(palette.locator('input:checked')).toHaveCount(0);
  await page.locator('#world-submit').tap();
  await expect(page.locator('#arrival')).toBeHidden();

  await page.locator('#menuToggle').tap();
  await page.locator('#myDecko').tap();
  await page.locator('#deckoStyleTab').tap();
  const wardrobePicker = page.locator('#avatarColor-custom');
  await expect(wardrobePicker).toBeHidden();
  await expect(wardrobePicker).toHaveValue('#2a7c6c');
  await page.locator('#avatarColor').getByRole('radio', { name: '바다' }).tap();
  await expect(wardrobePicker).toHaveValue('#557cca');
  await page.locator('#saveStyle').tap();
  await expect(page.locator('#drawer')).toBeHidden();
  await page.locator('#menuToggle').tap();
  await page.locator('#myDecko').tap();
  await page.locator('#deckoStyleTab').tap();
  await expect(page.locator('#avatarColor').getByRole('radio', { name: '바다' })).toBeChecked();
});
