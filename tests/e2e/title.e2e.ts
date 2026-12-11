import { expect, test } from '@playwright/test';

test('the title screen starts the game straight in my own village, and returning players land in the same one', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/?test&title');
  const title = page.locator('#title');
  await expect(title).toBeVisible();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.locator('.hud')).toBeHidden();
  await expect(page.locator('#title-start')).toBeFocused();
  await page.waitForTimeout(2600);
  await page.screenshot({ path: info.outputPath('title.png') });

  await page.keyboard.press('Enter');
  // The snowy meadow stays behind the setup; only the logo and house leave.
  await expect(title).toHaveClass(/setup-mode/);
  // First time here: name the village before walking in, with nothing to go back to.
  await expect(page.locator('#arrival-identity')).toBeVisible();
  await expect(page.locator('#arrival-back')).toBeHidden();
  await expect(page.locator('#world-name')).toBeFocused();
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath('name.png') });
  await expect(page.locator('#wizard-steps')).toContainText('1 / 3');
  await page.locator('#world-name').fill('포근한 마을');
  await page.locator('#wizard-next').click();
  await expect(page.locator('#wizard-steps')).toContainText('2 / 3');
  await expect(page.locator('#arrival-terrains input')).toHaveCount(6);
  await expect(page.locator('#arrival-terrains input').first()).toBeChecked();
  await page.locator('#arrival-terrains label').nth(3).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: info.outputPath('terrain.png') });
  await page.locator('#wizard-next').click();
  await expect(page.locator('#wizard-steps')).toContainText('3 / 3');
  await expect(page.locator('#arrival-avatars input')).toHaveCount(4);
  await page.locator('#arrival-accessories label').nth(3).click();
  await page.locator('#arrival-avatars label').nth(1).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: info.outputPath('character.png') });
  await page.locator('#arrival-name').fill('새싹');
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(title).toBeHidden();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('#field canvas')).toBeFocused();
  const saved = await page.evaluate(() => localStorage.getItem('deckoland-worlds'));
  expect(JSON.parse(saved ?? 'null')).toBeTruthy();

  // Reloading goes into the saved village instead of making another one.
  await page.reload();
  await page.locator('#title').click();
  await expect(page.locator('.hud')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBe(saved);
});

test('Start resumes the verified account founder before using local worlds', async ({ page }) => {
  const id = 'a'.repeat(32);
  const joins: unknown[] = [];
  await page.route('**/api/account', async (route) => {
    await route.fulfill({
      json: {
        available: true,
        signedIn: true,
        worlds: [
          { id: 'b'.repeat(32), title: '이웃 마을', name: '새싹', founder: false },
          { id, title: '솔숲', name: '새싹', founder: true },
        ],
      },
    });
  });
  await page.routeWebSocket(`**/village?room=${id}`, (socket) => {
    socket.onMessage((message) => joins.push(JSON.parse(String(message))));
  });
  await page.goto('/?test&title');
  await page.getByRole('button', { name: '시작하기', exact: true }).click();
  await expect
    .poll(() => joins[0])
    .toMatchObject({
      type: 'join',
      room: id,
      name: '새싹',
      create: false,
      account: true,
      resume: true,
    });
  await expect(page.locator('#arrival-identity')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
});

test('the title always offers the world and invitation list before first-time setup', async ({ page }) => {
  await page.route('**/api/account', (route) =>
    route.fulfill({ json: { available: true, signedIn: false, worlds: [] } }),
  );
  await page.goto('/?test&title');
  await expect(page.getByRole('button', { name: '시작하기', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '월드 목록', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('#arrival-library')).toBeVisible();
  await expect(page.locator('#arrival-code')).toBeVisible();
  await expect(page.locator('#account-sign-in')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
});
