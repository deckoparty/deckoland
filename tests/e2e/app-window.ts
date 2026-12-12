import { expect, type Page } from '@playwright/test';

/** The legacy app fixture skips the title and starts outdoors, unlike the normal app. */
export async function openLegacyAppHome(page: Page): Promise<void> {
  await page.goto('/?test&app');
  // deckoTest exists before the first HUD refresh, when the solo save is still to be loaded.
  await expect(page.locator('#loading')).toHaveJSProperty('hidden', true);
  await expect(page.locator('#appSettings')).toBeHidden();
  await page.evaluate(() => window.deckoTest.act('home'));
  await expect(page.getByRole('button', { name: '산책가기' })).toBeVisible();
}
