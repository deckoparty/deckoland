import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const image = `data:image/png;base64,${readFileSync('src-tauri/icons/icon.png').toString('base64')}`;
const scan = {
  icons: [{ id: 802, name: '메모 도구', x: 616, y: 616, w: 52, h: 48 }],
  windows: [{ id: '711', title: '메모장', x: 700, y: 360, w: 400, h: 260 }],
  taskbar: { x: 0, y: 672, w: 1280, h: 48 },
};

test('desktop walk uses only the selected scanned ID on click and returns home', async ({ page }, info) => {
  const network: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) network.push(request.url());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(
    ({ image, scan }) => {
      const calls: Array<[string, unknown]> = [];
      const mock = window as unknown as { calls: typeof calls; __TAURI_INTERNALS__: unknown };
      mock.calls = calls;
      Math.random = () => 0.1;
      mock.__TAURI_INTERNALS__ = {
        invoke: async (cmd: string, args: unknown) => {
          calls.push([cmd, args]);
          if (cmd === 'get_walk_info')
            return {
              x: 0,
              y: 0,
              w: 1280,
              h: 720,
              scale: 1,
              primary: { x: 0, y: 0, w: 1280, h: 720 },
              image,
              name: '덱코',
            };
          if (cmd === 'get_walk_scan') return scan;
          if (cmd === 'open_item') return true;
          return undefined;
        },
      };
    },
    { image, scan },
  );
  await page.goto(pathToFileURL('desktop/web/walk.html').href);
  await expect(page.locator('#sprite')).toBeVisible();
  const called = (name: string) =>
    page.evaluate(
      (command) => (window as unknown as { calls: Array<[string, unknown]> }).calls.filter(([cmd]) => cmd === command),
      name,
    );
  const open = page.getByRole('button', { name: '열어보기' });
  await expect(open).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#bubble')).toContainText('메모 도구');
  await expect.poll(() => called('set_walk_hit')).not.toHaveLength(0);
  expect(await called('open_item')).toHaveLength(0);
  await page.screenshot({ path: info.outputPath('walk.png') });
  await open.click();
  expect(await called('open_item')).toEqual([['open_item', { id: 802 }]]);
  await expect(page.locator('#bubble')).toContainText('열었어요');
  await page.locator('#body').dblclick();
  expect(await called('go_home')).toHaveLength(1);
  expect(network).toEqual([]);
});
