import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const root = fileURLToPath(new URL('../..', import.meta.url));
const prefix = '/desktop-smoke/';
const dist = path.join(root, 'dist-desktop');

test('the bundled desktop game loads its art and resumes an offline save under the desktop CSP @smoke', async ({
  page,
  baseURL,
}) => {
  const config = JSON.parse(await readFile(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
  execFileSync('bun', ['scripts/build-desktop.ts'], { cwd: root, stdio: 'inherit' });
  await page.route(`${baseURL}${prefix}**`, async (route) => {
    const resource = new URL(route.request().url()).pathname.slice(prefix.length) || 'index.html';
    if (!/^(?:assets\/)?[\w.-]+$/.test(resource)) return route.abort();
    await route.fulfill({
      path: path.join(dist, resource),
      headers: { 'Content-Security-Policy': config.app.security.csp },
    });
  });
  const blocked: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) blocked.push(message.text());
  });
  const network: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(`${baseURL}${prefix}`) && !request.url().startsWith(`blob:${baseURL}/`))
      network.push(request.url());
  });

  await page.goto(`${prefix}?test&intro`);
  await expect(page.getByRole('link', { name: '온라인 마을 · 브라우저에서 열기' })).toHaveAttribute(
    'href',
    'https://land.decko.party/',
  );
  await page.locator('#arrival-solo').click();
  await page.locator('#world-name').fill('데스크톱 검수');
  await page.locator('#arrival-name').fill('작은 덱코');
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.imageSizes().red)).toEqual({ w: 1312, h: 1199 });
  await page.reload();
  await page.getByRole('button', { name: '데스크톱 검수', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.locator('#coinCount')).toHaveText('8');

  await page.setViewportSize({ width: 158, height: 140 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${prefix}pet.html`);
  const greet = page.getByRole('button', { name: '덱코에게 인사하기' });
  const status = page.getByRole('status');
  await expect(page.getByRole('main', { name: '작은 덱코의 집' })).toBeVisible();
  await expect(page.locator('.pet-heart')).toHaveCSS('opacity', '0');
  await greet.click();
  await expect(status).toHaveText('덱코가 인사해요!');
  await expect(page.locator('.pet-heart')).toHaveCSS('opacity', '1');
  await expect(page.locator('.pet-sprite')).toHaveCSS('animation-name', 'none');
  await expect(status).toBeEmpty();
  await greet.press('Enter');
  await expect(status).toHaveText('덱코가 인사해요!');
  await expect(page.locator('.pet-heart')).toHaveCSS('opacity', '1');

  await page.goto(`${prefix}roam.html`);
  await expect(page.locator('.roaming-sprite')).toBeVisible();
  await expect(page.locator('.roaming-sprite')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.setViewportSize({ width: 400, height: 640 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { value: 'Win32' });
    const calls: string[] = [];
    Object.assign(window, {
      nativeCalls: calls,
      __TAURI_INTERNALS__: { invoke: async (command: string) => calls.push(command) },
    });
  });
  await page.goto(`${prefix}?test&title`);
  await expect(page.locator('#title-worlds')).toBeHidden();
  await page.locator('#title-start').click();
  const room = page.locator('#focusRoom');
  await expect(room).toBeVisible();
  const growth = page.locator('#appGrowth');
  await expect(growth).toBeVisible();
  await expect(growth.locator('#lvNum')).toHaveText('1');
  const growthBounds = (await growth.boundingBox())!;
  const actionsBounds = (await room.boundingBox())!;
  expect(growthBounds.x + growthBounds.width).toBeLessThan(actionsBounds.x);
  const nativeCalls = () => page.evaluate(() => (window as unknown as { nativeCalls: string[] }).nativeCalls);
  await room.getByRole('button', { name: '마을 둘러보기' }).click();
  await expect(room).toBeHidden();
  await expect(page.locator('#menuToggle')).toBeVisible();
  expect(await nativeCalls()).not.toContain('start_walk');
  await page.getByRole('button', { name: '집에 들어가기' }).click();
  await expect(room).toBeVisible();
  const walk = room.getByRole('button', { name: '산책가기' });
  const globe = room.getByRole('button', { name: '마을 둘러보기' });
  await expect(walk).toHaveCSS('clip-path', 'inset(50%)');
  await globe.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(walk).toBeFocused();
  await expect(walk).toHaveCSS('clip-path', 'none');
  expect((await walk.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(globe).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(nativeCalls).toContain('start_walk');
  expect(blocked).toEqual([]);
  expect(network).toEqual([]);
});
