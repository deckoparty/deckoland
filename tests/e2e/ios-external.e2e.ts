import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const root = fileURLToPath(new URL('../..', import.meta.url));
const prefix = '/ios-external-smoke/';
const room = '0123456789abcdef0123456789abcdef';
const remoteTitle = 'Not an offline village';

test('external iPhone beta only creates and resumes local villages, without multiplayer controls @smoke', async ({
  page,
  baseURL,
}) => {
  execFileSync('bun', ['scripts/build.ts', '--ios-solo'], { cwd: root, stdio: 'inherit' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ room, remoteTitle }) => {
      const key = 'deckoland-worlds';
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({ [room]: { mode: 'shared', id: room, title: remoteTitle, name: 'Remote player' } }),
        );
    },
    { room, remoteTitle },
  );
  await page.route(`${baseURL}${prefix}**`, async (route) => {
    const resource = new URL(route.request().url()).pathname.slice(prefix.length) || 'index.html';
    if (!/^(?:assets\/)?[\w.-]+$/.test(resource)) return route.abort();
    return route.fulfill({ path: path.join(root, 'dist-ios', resource) });
  });
  const unexpected: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(`${baseURL}${prefix}`) && !request.url().startsWith('blob:')) {
      unexpected.push(request.url());
    }
  });
  page.on('websocket', ({ url }) => unexpected.push(url()));

  await page.goto(`${prefix}?login=1&test&app#space=${room}`);
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('meta[name="deckoland-distribution"]')).toHaveAttribute('content', 'solo-external');
  await expect(page.locator('#worlds-shared-section')).toBeHidden();
  expect(await page.evaluate(() => 'deckoTest' in window)).toBe(false);
  await page.locator('#title-start').click();
  await page.locator('#arrival-name').fill('오프라인 덱코');
  await expect(page.locator('#world-submit')).toBeHidden();
  await page.locator('#arrival-next').click();
  await expect(page.locator('#world-name')).toBeVisible();
  await page.getByRole('radio', { name: '곶이 뻗은 섬' }).check();
  await page.locator('#world-name').fill('오프라인 곶');
  await page.locator('#world-submit').click();
  await expect(page.locator('#arrival')).toBeHidden();
  await page.keyboard.press('/');
  await expect(page.locator('#chat')).toBeHidden();
  await expect(page.locator('#chatToggle')).toBeHidden();
  await page.locator('#menuToggle').click();
  await expect(page.locator('#villageShare')).toBeHidden();
  await expect(page.locator('#residents')).toBeHidden();

  await page.reload();
  await page.locator('#title-start').click();
  await expect(page.locator('#arrival')).toBeHidden();
  await expect(page.locator('#coinCount')).toHaveText('8');
  expect(
    await page.evaluate(() => {
      const worlds = Object.values(JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}'));
      const local = worlds.find(
        (entry): entry is { mode: string; id: string } =>
          !!entry && typeof entry === 'object' && 'mode' in entry && entry.mode === 'solo' && 'id' in entry,
      );
      const data = local && JSON.parse(localStorage.getItem(`deckoland-solo-${local.id}`) ?? '{}');
      return data && { name: data.name, version: data.map?.version, family: data.map?.family };
    }),
  ).toEqual({ name: '오프라인 덱코', version: 4, family: 'peninsula' });
  await expect(page.getByText(remoteTitle, { exact: true })).toHaveCount(0);
  expect(unexpected).toEqual([]);
  const blocked = await page.evaluate(async () => {
    try {
      await fetch('/this-should-be-blocked-by-solo-csp');
      return false;
    } catch {
      return true;
    }
  });
  expect(blocked).toBe(true);
  expect(unexpected).toEqual([]);
});
