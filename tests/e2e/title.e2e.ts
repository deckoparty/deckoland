import { expect, test } from '@playwright/test';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

test('solo start leads to character setup; returning players see the village they will resume', async ({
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
  await page.screenshot({ path: info.outputPath('title.png') });

  await page.mouse.click(420, 200);
  await expect(page.locator('#arrival')).toBeHidden();
  await page.getByRole('button', { name: '혼자 시작하기', exact: true }).click();
  await expect(title).toHaveClass(/setup-mode/);
  await expect(page.locator('#arrival-identity')).toBeVisible();
  // Character first: the next scene asks where to settle.
  await expect(page.locator('#world-title-field')).toBeHidden();
  await expect(page.locator('#arrival-avatars')).toBeVisible();
  await expect(page.locator('#arrival-color')).toBeVisible();
  await expect(page.locator('#terrain-field')).toBeHidden();
  await expect(page.locator('#arrival-back')).toBeHidden();
  await expect(page.locator('#arrival-name')).toBeFocused();
  await page.screenshot({ path: info.outputPath('character.png') });
  await page.locator('#arrival-name').fill('새싹');
  await page.locator('#arrival-next').click();
  await expect(page.locator('#arrival-terrains canvas').first()).toBeVisible();
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(title).toBeHidden();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('#field canvas')).toBeFocused();
  const saved = await page.evaluate(() => localStorage.getItem('deckoland-worlds'));
  expect(JSON.parse(saved ?? 'null')).toBeTruthy();

  // Reloading goes into the saved village instead of making another one.
  await page.reload();
  await page.getByRole('button', { name: '이어하기 내 마을' }).click();
  await expect(page.locator('.hud')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBe(saved);
});

test('Tapping start resumes the verified account founder before using local worlds', async ({ page }) => {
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
  await page.getByRole('button', { name: '이어하기 솔숲' }).click();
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

test('the title separates solo, invitation and login; back restores the code and keyboard focus', async ({ page }) => {
  await page.route('**/api/account', (route) =>
    route.fulfill({ json: { available: true, signedIn: false, worlds: [] } }),
  );
  await page.goto('/?test&title');
  await expect(page.getByRole('button', { name: '혼자 시작하기' })).toBeFocused();
  await page.keyboard.press('Tab');
  const together = page.getByRole('button', { name: '함께하기' });
  await expect(together).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#title-start')).toBeHidden();
  await expect(page.locator('#arrival-new')).toBeVisible();
  await expect(page.locator('#arrival-code')).toBeHidden();
  await expect(page.locator('#account-sign-in')).toBeHidden();
  await page.locator('#open-invite').click();
  const code = page.locator('#arrival-code');
  await expect(code).toBeFocused();
  await code.fill('my-invite');
  await page.locator('#library-login').click();
  await expect(page.locator('#account-sign-in')).toBeFocused();
  await expect(code).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(code).toHaveValue('my-invite');
  await page.locator('#arrival-join').click();
  await expect(page.locator('#arrival-name')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(code).toBeFocused();
  await expect(code).toHaveValue('my-invite');
  await page.keyboard.press('Escape');
  await expect(page.locator('#open-invite')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(together).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
});

test('a changed destination opens the picker instead of silently entering another village', async ({ page }) => {
  const id = 'a'.repeat(32);
  let title = '노을섬';
  await page.route('**/api/account', (route) =>
    route.fulfill({
      json: { available: true, signedIn: true, worlds: [{ id, title, name: '새싹', founder: true }] },
    }),
  );
  await page.goto('/?test&title');
  const resume = page.getByRole('button', { name: '이어하기 노을섬' });
  await expect(resume).toBeVisible();
  title = '다른 섬';
  await resume.click();
  await expect(page.locator('#worlds-account .world-row')).toContainText('다른 섬');
  await expect(page.locator('#crossing')).toBeHidden();
  await expect(page.locator('#arrival-email')).toBeHidden();
  await expect(page.locator('#arrival-invite')).toBeHidden();
});

test('the optional first-run settings keep the land preset and custom village name', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&title');
  await expect(page.locator('#title-start')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#arrival-name')).toBeFocused();
  await page.locator('#arrival-name').fill('새싹');
  await page.locator('#arrival-next').click();
  await expect(page.locator('#terrain-field')).toBeVisible();
  await expect(page.locator('#arrival-terrains input')).toHaveCount(TERRAIN_PRESETS.length + 1);
  const preset = TERRAIN_PRESETS[2];
  await page.getByRole('radio', { name: preset.name, exact: true }).check();
  await page.locator('#world-name').fill('노을 마을');
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  const saved = await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}');
    const world = Object.values(stored)[0] as { id: string; title: string };
    const state = JSON.parse(localStorage.getItem(`deckoland-solo-${world.id}`) ?? '{}');
    return { title: world.title, terrain: state.map };
  });
  expect(saved).toEqual({ title: '노을 마을', terrain: preset.recipe });
});

test('the compact app preview opens and resumes directly inside the house', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&title&app');
  const start = page.locator('#title-start');
  await expect(start).toBeFocused();
  await expect(start).toHaveCSS('outline-style', 'solid');
  await start.click();
  await expect(page.locator('#terrain-field')).toBeHidden();
  await page.locator('#arrival-name').fill('새싹');
  await page.locator('#arrival-next').click();
  await expect(page.locator('#terrain-field')).toBeVisible();
  await page.locator('#world-submit').click();
  await expect(page.locator('#focusRoom')).toBeVisible();
  await expect(page.locator('#focus')).toHaveAttribute('aria-label', '산책가기');
  await expect(page.locator('#title')).toBeHidden();
  await page.reload();
  await page.locator('#title-start').click();
  await expect(page.locator('#focusRoom')).toBeVisible();
  const village = page.getByRole('button', { name: '마을 둘러보기' });
  await expect(village).toBeVisible();
  const target = (await village.boundingBox())!;
  expect(target.height).toBeGreaterThanOrEqual(44);
  expect(target.y + target.height).toBeLessThanOrEqual(640);
  await village.focus();
  await expect(village).toHaveCSS('outline-style', 'solid');
  await village.press('Enter');
  await expect(page.locator('#focusRoom')).toBeHidden();
  await expect(page.locator('#menuToggle')).toBeVisible();
  expect(await page.evaluate(() => window.deckoTest.get().autoWorking)).toBe(false);
  const home = page.locator('#go');
  await expect(home).toContainText('집에 들어가기');
  await home.click();
  await expect(page.locator('#focusRoom')).toBeVisible();
  await expect(village).toBeVisible();
  expect(await page.evaluate(() => window.deckoTest.get().autoWorking)).toBe(true);
  // Saved worlds are reached from the village menu, never from inside the house.
  await expect(page.getByRole('tab', { name: '월드', exact: true })).toHaveCount(0);
  await village.click();
  await page.locator('#menuToggle').click();
  await page.getByRole('button', { name: '다른 마을 가기' }).click();
  const saved = page.locator('#worlds-solo .world-row');
  await expect(saved).toBeFocused();
  await saved.click();
  await expect(page.locator('#focusRoom')).toBeVisible();
});

test('앱 창의 타이틀에는 월드 목록 버튼이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&title&app');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('#title-worlds')).toBeHidden();
});
