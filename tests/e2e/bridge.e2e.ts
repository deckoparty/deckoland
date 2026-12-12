import { expect, type Page, test } from '@playwright/test';
import type { Point } from '../../src/shared/map';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';

const view = { width: 1280, height: 800 };

async function walk(page: Page, goal: Point, click = false): Promise<void> {
  if (click) {
    // The camera eases into its centered point, especially in the second page.
    // Click against the settled world projection, not an in-flight view.
    await page.waitForFunction(() => {
      const { p, cam, scale } = window.deckoTest.get();
      return cam !== null && Math.abs((p.x - cam.x) * scale - innerWidth / 2) < 1.5;
    });
    const p = await page.evaluate(({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    }, goal);
    await page.mouse.click(p.x, p.y);
  } else {
    // Set the initial waypoints by routing normally, never by teleporting.
    expect(await page.evaluate((p) => window.deckoTest.go(p), goal)).toBe(true);
  }
  await page.waitForFunction(
    ({ x, y }) => {
      const { p, route } = window.deckoTest.get();
      return route === 0 && Math.hypot(p.x - x, p.y - y) < 4;
    },
    goal,
    { timeout: 20_000 },
  );
}

test('two residents can pass on either side of the wider bridge', async ({ browser, baseURL }, info) => {
  const [first, second] = await Promise.all([1, 2].map(() => browser.newContext({ baseURL, viewport: view })));
  try {
    const [west, east] = await Promise.all([first!.newPage(), second!.newPage()]);
    await west.goto('/?test&intro&app');
    // A random shared island need not have a bridge. Share the tidal strait.
    await west.evaluate((map) => {
      const id = map.seed;
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, mode: 'solo', title: '다리섬' } }));
      localStorage.setItem(`deckoland-solo-${id}`, JSON.stringify({ name: '노을', map }));
    }, TERRAIN_PRESETS[0].recipe);
    await west.reload();
    await west.getByRole('button', { name: '다리섬', exact: true }).click();
    await expect(west.locator('#arrival')).toBeHidden();
    await west.click('#app-village');
    await west.locator('#menuToggle').dispatchEvent('click');
    await west.click('#villageShare');
    await west.click('#shareConvert');
    await expect.poll(() => west.evaluate(() => window.deckoTest.get().netStatus)).toBe('online');
    const room = await west.evaluate(() => window.deckoTest.get().activeRoom);
    await west.goto(`/?test&intro#space=${room}`);
    await west.click('#arrival-join');
    await expect(west.locator('#arrival')).toBeHidden();
    await east.goto(`/?test&intro#space=${room}`);
    await east.click('#arrival-join');
    await east.fill('#arrival-name', '바람');
    await east.locator('[name="arrival-kind"][value="blue"]').check();
    await east.click('#world-submit');
    await expect(east.locator('#arrival')).toBeHidden();

    // Both lanes were water in the 41 px bridge; the centerline is unchanged.
    const [x, w, north, south] = [804, 255, 486, 541];
    const center = x + w / 2;
    await Promise.all([walk(west, { x: x - 14, y: north }), walk(east, { x: x + w + 14, y: south })]);
    await Promise.all([walk(west, { x: center - 9, y: north }, true), walk(east, { x: center + 9, y: south }, true)]);
    await expect
      .poll(() =>
        west.evaluate(
          ({ x, y }) =>
            window.deckoTest.get().peers.some((peer) => Math.hypot((peer.x ?? -1) - x, (peer.y ?? -1) - y) < 8),
          { x: center + 9, y: south },
        ),
      )
      .toBe(true);
    await west.screenshot({ path: info.outputPath('two-deckos-on-the-bridge.png') });
    await Promise.all([walk(west, { x: x + w + 14, y: north }, true), walk(east, { x: x - 14, y: south }, true)]);
  } finally {
    await Promise.all([first!.close(), second!.close()]);
  }
});
