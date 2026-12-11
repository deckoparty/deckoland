import { expect, type Page, test } from '@playwright/test';

const seed = '12345678'.repeat(4);

async function openSolo(page: Page, id: string, extra: Record<string, unknown> = {}) {
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, seed, extra }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '뱀 마을' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map: { version: 3, seed }, coins: 5, time: 'day', weather: 'clear', ...extra }),
      );
    },
    { id, seed, extra },
  );
  await page.reload();
  await page.getByRole('button', { name: '뱀 마을' }).click();
  await expect(page.locator('#arrival')).toBeHidden();
}

/** A way out of the door cell that is not a wall: [key, stick x, stick y]. */
async function openWay(page: Page): Promise<[string, number, number]> {
  const bits = await page.evaluate(() => {
    const run = window.deckoTest.hut()!;
    return run.maze.open[run.start]!;
  });
  if (bits & 1) return ['ArrowUp', 0, -1];
  if (bits & 2) return ['ArrowRight', 1, 0];
  return ['ArrowLeft', -1, 0];
}

/** Walks in the world to the hut door, the same way a tap would. */
async function walkToHut(page: Page) {
  expect(await page.evaluate(() => window.deckoTest.go(window.deckoTest.places.hut!))).toBe(true);
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      const q = window.deckoTest.places.hut!;
      return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 40;
    },
    undefined,
    { timeout: 60_000 },
  );
}

test('the snake hut: ride up, step off at the door, walk the maze, escape with the acorns for coins and experience', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await openSolo(page, '5a4e0000000000000000000000000001', {
    pocket: { seeds: 12, saplings: 0, benches: 0, mats: 0, carts: 1 },
  });
  await page.keyboard.press('b');
  await walkToHut(page);
  await expect(page.locator('#actionLabel')).toHaveText('오두막 들어가기');
  await page.screenshot({ path: info.outputPath('hut-outside.png') });
  expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(true);

  await page.keyboard.press('e');
  await expect(page.locator('#hut')).toBeVisible();
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({
    riding: false,
    inHut: { status: 'play', acorns: 3 },
  });
  // No cart, no bag, no chat inside; the world HUD is out of the way.
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.deckoTest.get().riding)).toBe(false);
  await expect(page.locator('#note')).toHaveText('오두막 안에서는 수레를 탈 수 없어요.');
  await page.keyboard.press('q');
  await expect(page.locator('#drawer')).toBeHidden();
  await expect(page.locator('#quickSlots')).toBeHidden();
  await expect(page.locator('#hutAcorns')).toHaveText('도토리 0/3');

  // Walking up from the door moves through the maze while the world Decko stays put.
  const outside = await page.evaluate(() => window.deckoTest.get().p);
  const start = await page.evaluate(() => window.deckoTest.get().inHut!.cell);
  await page.evaluate(() => {
    const run = window.deckoTest.hut()!;
    run.snakes = [];
  });
  const [key] = await openWay(page);
  await page.keyboard.down(key);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().inHut!.cell)).not.toBe(start);
  await page.keyboard.up(key);
  expect(await page.evaluate(() => window.deckoTest.get().p)).toEqual(outside);
  await page.screenshot({ path: info.outputPath('hut-inside.png') });

  // With the acorns in the bag, the open door lets the Decko out with the reward.
  await page.evaluate(() => {
    const run = window.deckoTest.hut()!;
    run.acorns = [];
  });
  await expect(page.locator('#hutAcorns')).toHaveText('입구로 돌아가요!');
  // Head back the way it came.
  const back = { ArrowUp: 'ArrowDown', ArrowRight: 'ArrowLeft', ArrowLeft: 'ArrowRight' }[key]!;
  await page.keyboard.down(back);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().inHut?.status ?? 'out')).not.toBe('play');
  await page.keyboard.up(back);
  await expect(page.locator('#hut')).toBeHidden();
  await expect(page.locator('#note')).toContainText('도토리를 모두 들고 빠져나왔어요! 10코인과 경험치');
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ coins: 15, inHut: null });
  expect(await page.evaluate(() => window.deckoTest.get().xp)).toBeGreaterThan(0);
  await expect(page.locator('#quickSlots')).toBeVisible();
});

test('a snake catches the Decko and puts it back outside with nothing lost; Esc also leaves', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await openSolo(page, '5a4e0000000000000000000000000002');
  await walkToHut(page);
  await page.keyboard.press('e');
  await expect(page.locator('#hut')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#hut')).toBeHidden();
  await expect(page.locator('#note')).toHaveText('오두막에서 나왔어요.');

  await page.keyboard.press('e');
  await expect(page.locator('#hut')).toBeVisible();
  await page.evaluate(() => {
    const run = window.deckoTest.hut()!;
    run.time = 10;
    // Two cells up the open way from the door, already smelling the Decko.
    const bits = run.maze.open[run.start]!;
    const step = bits & 1 ? -run.maze.cols : bits & 2 ? 1 : -1;
    const snake = run.snakes[0]!;
    snake.from = snake.to = run.start + step;
    snake.t = 0;
  });
  await expect(page.locator('#hutAcorns')).toHaveText('뱀에게 잡혔어요!');
  await page.screenshot({ path: info.outputPath('hut-caught.png') });
  await expect(page.locator('#hut')).toBeHidden();
  await expect(page.locator('#note')).toHaveText('뱀에게 잡혔어요. 오두막 밖으로 나왔어요.');
  expect(await page.evaluate(() => window.deckoTest.get().coins)).toBe(5);
});

test('touch: the stick walks the maze on a phone', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await openSolo(page, '5a4e0000000000000000000000000003');
    await walkToHut(page);
    await page.locator('#go').tap();
    await expect(page.locator('#hut')).toBeVisible();
    await expect(page.locator('#joystick')).toBeVisible();
    await page.evaluate(() => {
      window.deckoTest.hut()!.snakes = [];
    });
    const start = await page.evaluate(() => window.deckoTest.get().inHut!.cell);
    const pad = (await page.locator('#joystick').boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const x = pad.x + pad.width / 2;
    const y = pad.y + pad.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    const [, sx, sy] = await openWay(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + sx * pad.width * 0.4, y: y + sy * pad.height * 0.4 }],
    });
    await expect.poll(() => page.evaluate(() => window.deckoTest.get().inHut!.cell)).not.toBe(start);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.screenshot({ path: info.outputPath('hut-phone.png') });
    await page.locator('#hutLeave').tap();
    await expect(page.locator('#hut')).toBeHidden();
  } finally {
    await context.close();
  }
});
