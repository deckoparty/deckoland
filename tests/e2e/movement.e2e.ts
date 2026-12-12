import { expect, type Page, test } from '@playwright/test';

async function approachHouse(page: Page, shared = false) {
  if (shared) {
    await page.goto('/?test&intro');
    await page.click('#arrival-new');
    await page.fill('#world-name', '모퉁이');
    await page.fill('#arrival-name', '두리');
    await page.click('#world-submit');
    await expect(page.locator('#arrival')).toBeHidden();
  } else await page.goto('/?test');
  await expect(page.locator('#loading')).toBeHidden();
  // The first rendered frame can precede solo arrival and its house collision.
  await page.waitForFunction(() => window.deckoTest.get().visibleHomes.includes(0));
  const geometry = await page.evaluate(() => {
    const test = window.deckoTest;
    const home = test.places.home!;
    const y = home.y - 40;
    let outer = home.x;
    while (outer < home.x + 130 && !test.clear(outer, y)) outer++;
    const approach = { x: outer + 52, y };
    if (outer === home.x || !test.clear(outer, y) || !test.clear(approach.x, approach.y))
      throw new Error('No walkable house edge or approach');
    if (!test.go(approach)) throw new Error('No route to the house approach');

    // An integer sample can overstate the collision edge by nearly a pixel.
    // Locate the boundary more precisely than the assertions' 0.1px tolerance.
    let inner = outer - 1;
    while (outer - inner > 0.01) {
      const mid = (inner + outer) / 2;
      if (test.clear(mid, y)) outer = mid;
      else inner = mid;
    }
    return { wall: outer, approach };
  });
  await page.waitForFunction(
    (p) => {
      const player = window.deckoTest.get();
      return player.route === 0 && Math.hypot(player.p.x - p.x, player.p.y - p.y) < 2.5;
    },
    geometry.approach,
    { timeout: 12_000 },
  );
  return geometry;
}

// Start watching before the diagonal input and keep the first qualifying frame.
// A second round trip to the browser can sample beyond the end of the wall.
async function checkSlide(page: Page, wall: number, pastY: number, steer: () => Promise<unknown>) {
  const [sample] = await Promise.all([
    page.waitForFunction(
      ({ wall, pastY }) => {
        const { p } = window.deckoTest.get();
        if (p.y <= pastY) return;
        return { x: p.x, clear: window.deckoTest.clear(p.x, p.y), besideWall: !window.deckoTest.clear(wall - 1, p.y) };
      },
      { wall, pastY },
    ),
    steer(),
  ]);
  const slid = await sample.jsonValue();
  expect(slid?.besideWall).toBe(true);
  expect(slid?.x).toBeGreaterThanOrEqual(wall - 0.1);
  expect(slid?.clear).toBe(true);
}

test('a house contact settles without clipping, slides on diagonal input and releases immediately @smoke', async ({
  page,
}) => {
  const { wall, approach } = await approachHouse(page);
  await page.keyboard.down('ArrowLeft');
  try {
    await page.waitForFunction(() => Math.abs(window.deckoTest.avatar()?.contactLean ?? 0) > 0.007);
    await page.waitForFunction(
      () => window.deckoTest.avatar()?.contact && window.deckoTest.avatar()?.contactLean === 0,
    );
    const stopped = await page.evaluate(() => window.deckoTest.get().p);
    expect(stopped.x).toBeGreaterThanOrEqual(wall - 0.1);
    expect(stopped.x).toBeLessThan(wall + 1.5);
    expect(stopped.y).toBeCloseTo(approach.y);
    try {
      await checkSlide(page, wall, stopped.y + 14, () => page.keyboard.down('ArrowDown'));
    } finally {
      await page.keyboard.up('ArrowDown');
    }
  } finally {
    await page.keyboard.up('ArrowLeft');
  }
  await page.keyboard.down('ArrowRight');
  try {
    await page.waitForFunction((edge) => window.deckoTest.get().p.x > edge + 26, wall);
  } finally {
    await page.keyboard.up('ArrowRight');
  }
});

test('holding a diagonal around a shared house corner does not rewind the walker', async ({ page }) => {
  const corrections: unknown[] = [];
  page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(String(payload));
      if (message.type === 'elevation-position') corrections.push(message);
    });
  });
  const { wall } = await approachHouse(page, true);
  await page.keyboard.down('ArrowLeft');
  try {
    await page.waitForFunction(() => window.deckoTest.avatar()?.contact);
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(
      (wall) => {
        const { p } = window.deckoTest.get();
        return p.x < wall - 24 && p.y > window.deckoTest.places.home!.y;
      },
      wall,
      { timeout: 5000 },
    );
  } finally {
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('ArrowLeft');
  }
  expect(await page.evaluate(() => window.deckoTest.get().netStatus)).toBe('online');
  expect(corrections).toEqual([]);
});

test('a touch stick glides along the same wall without decorative motion in reduced-motion mode', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    const { wall } = await approachHouse(page);
    const cdp = await context.newCDPSession(page);
    const pad = page.locator('#joystick');
    await expect(pad).toBeHidden();
    const x = 72;
    const y = 652;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + 25, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await expect(pad).toBeVisible();
    await page.waitForFunction(() => window.deckoTest.avatar()?.contact);
    expect(await page.evaluate(() => window.deckoTest.avatar()?.contactLean)).toBe(0);
    const start = await page.evaluate(() => window.deckoTest.get().p.y);
    await checkSlide(page, wall, start + 14, () =>
      cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 20 }] }),
    );
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await context.close();
  }
});

test('the standard gamepad mapping can steer off an obstacle without a second button', async ({ page }) => {
  await page.addInitScript(() => {
    const axes = [0, 0];
    const pad = {
      connected: true,
      mapping: 'standard',
      axes,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.addEventListener('test-axes', (event) =>
      axes.splice(0, 2, ...(event as CustomEvent<[number, number]>).detail),
    );
  });
  const { wall, approach } = await approachHouse(page);
  const axes = (x: number, y: number) =>
    page.evaluate((detail) => window.dispatchEvent(new CustomEvent('test-axes', { detail })), [x, y]);
  await axes(-1, 0);
  await page.waitForFunction(() => window.deckoTest.avatar()?.contact);
  await checkSlide(page, wall, approach.y + 12, () => axes(-0.8, 0.5));
  await axes(1, 0);
  await page.waitForFunction((edge) => window.deckoTest.get().p.x > edge + 20, wall);
  await axes(0, 0);
});
