import { expect, type Page, test } from '@playwright/test';

const seed = '12345678'.repeat(4);

async function openSolo(page: Page, id: string) {
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, seed }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '나무 마을' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map: { version: 3, seed }, coins: 5, time: 'day', weather: 'clear' }),
      );
    },
    { id, seed },
  );
  await page.reload();
  await page.getByRole('button', { name: '나무 마을' }).click();
  await expect(page.locator('#arrival')).toBeHidden();
}

async function walkToSquirrel(page: Page) {
  expect(await page.evaluate(() => window.deckoTest.go(window.deckoTest.places.climb!))).toBe(true);
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      const q = window.deckoTest.places.climb!;
      return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 40;
    },
    undefined,
    { timeout: 60_000 },
  );
}

const climbState = (page: Page) => page.evaluate(() => window.deckoTest.get().inClimb);

test('talk to the squirrel, climb the acorn tree with jumps, and reach the top for coins and experience', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await openSolo(page, 'c11b0000000000000000000000000001');
  await walkToSquirrel(page);
  await expect(page.locator('#actionLabel')).toHaveText('다람이에게 말 걸기');
  await page.screenshot({ path: info.outputPath('climb-squirrel.png') });

  // Dami answers in a speech bubble over its head; "later" goes back to the world.
  await page.keyboard.press('e');
  const bubble = page.getByRole('dialog', { name: '다람이의 말' });
  await expect(bubble).toBeVisible();
  await expect(page.locator('#squirrelLine')).toContainText('황금 도토리');
  await expect(page.locator('#actionLabel')).toHaveText('나무 오르기');
  await expect(page.locator('#drawer')).toBeHidden();
  await page.screenshot({ path: info.outputPath('climb-talk.png') });
  await page.locator('#climbRules').click();
  await expect(page.locator('#squirrelLine')).toContainText('10코인');
  await expect(page.locator('#climbRules')).toBeHidden();
  await page.locator('#climbLater').click();
  await expect(bubble).toBeHidden();
  expect(await climbState(page)).toBeNull();
  // Esc also ends the talk, and walking away leaves Dami quiet.
  await page.keyboard.press('e');
  await expect(bubble).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bubble).toBeHidden();
  await page.keyboard.press('e');
  await expect(bubble).toBeVisible();
  await page.keyboard.down('ArrowDown');
  await expect(bubble).toBeHidden();
  await page.keyboard.up('ArrowDown');
  await walkToSquirrel(page);

  await page.keyboard.press('e');
  await page.locator('#climbStart').click();
  await expect(page.locator('#climb')).toBeVisible();
  await expect(page.locator('#field canvas')).toBeFocused();
  expect(await climbState(page)).toMatchObject({ status: 'play', y: 0, rest: 0 });
  await expect(page.locator('#climbHeight')).toContainText('0m');
  await expect(page.locator('#quickSlots')).toBeHidden();

  // Up jumps when no vine is in reach; the right arrow carries the Decko onto the first mushroom shelf.
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => (await climbState(page))!.y).toBeGreaterThan(0.8);
  // Let go of the arrow at the top of the jump so the Decko drops onto the shelf instead of past it.
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(700);
  expect((await climbState(page))!.y).toBeGreaterThan(1);
  await page.screenshot({ path: info.outputPath('climb-first-shelf.png') });

  // Up grabs the first vine and climbs it.
  await page.evaluate(() => {
    const run = window.deckoTest.climb()!;
    const v = run.course.vines[0]!;
    const below = run.course.ledges.findIndex((l) => Math.abs(l.y - v.from) < 0.01 && l.x <= v.x && v.x <= l.x + l.w);
    Object.assign(run, { x: v.x, y: v.from, vx: 0, vy: 0, ground: below, vine: -1, fell: v.from });
  });
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => (await climbState(page))!.vine).toBe(true);
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowUp');
  await page.screenshot({ path: info.outputPath('climb-vine.png') });

  // Dropped just above the crown, the Decko lands by the golden acorn and comes back down with the prize.
  await page.evaluate(() => {
    const run = window.deckoTest.climb()!;
    Object.assign(run, { x: run.course.goal.x, y: run.course.top + 1.5, vx: 0, vy: 0, ground: -1, vine: -1 });
  });
  await expect(page.locator('#climbHeight')).toHaveText('꼭대기 도착!');
  await page.screenshot({ path: info.outputPath('climb-top.png') });
  await expect(page.locator('#climb')).toBeHidden();
  await expect(page.locator('#note')).toContainText('황금 도토리에 닿았어요! 10코인과 경험치');
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({ coins: 15, inClimb: null });
  expect(await page.evaluate(() => window.deckoTest.get().xp)).toBeGreaterThan(0);
});

test('a fall lands on the rest branch, and Esc comes back down with nothing gained', async ({ page }, info) => {
  await openSolo(page, 'c11b0000000000000000000000000002');
  await walkToSquirrel(page);
  await page.keyboard.press('e');
  await page.locator('#climbStart').click();
  await expect(page.locator('#climb')).toBeVisible();
  await page.evaluate(() => {
    const run = window.deckoTest.climb()!;
    const rest = run.course.rests[0]!;
    Object.assign(run, { x: 0.5, y: rest + 6, vx: 0, vy: 0, ground: -1, vine: -1, fell: rest + 6 });
  });
  await expect.poll(async () => (await climbState(page))!.rest).toBe(1);
  await expect(page.locator('#climbHeight')).toContainText('쉼터 1/1');
  await page.screenshot({ path: info.outputPath('climb-rest.png') });
  // Space is a jump key too.
  const rest = (await climbState(page))!.y;
  await page.keyboard.down('Space');
  await expect.poll(async () => (await climbState(page))!.y).toBeGreaterThan(rest + 0.5);
  await page.keyboard.up('Space');
  // Above the rest a cracked shelf gives way under a Decko that waits on it, back onto the rest.
  await page.evaluate(() => {
    const run = window.deckoTest.climb()!;
    const i = run.course.ledges.findIndex((l) => l.crumble && l.y > run.course.rests[0]!);
    const l = run.course.ledges[i]!;
    Object.assign(run, { x: l.x + l.w / 2, y: l.y, vx: 0, vy: 0, ground: i, vine: -1, fell: l.y });
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('climb-crumble.png') });
  await expect.poll(async () => (await climbState(page))!.y).toBe(rest);
  await page.keyboard.press('Escape');
  await expect(page.locator('#climb')).toBeHidden();
  await expect(page.locator('#note')).toHaveText('나무에서 내려왔어요. 다람이가 기다리고 있어요.');
  expect(await page.evaluate(() => window.deckoTest.get().coins)).toBe(5);
});

test('touch: the jump button and stick climb on a phone', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await openSolo(page, 'c11b0000000000000000000000000003');
    await walkToSquirrel(page);
    await page.locator('#go').tap();
    await page.locator('#climbStart').tap();
    await expect(page.locator('#climb')).toBeVisible();
    await expect(page.locator('#joystick')).toBeVisible();
    const jump = page.locator('#climbJump');
    await expect(jump).toBeVisible();
    await expect(jump).toBeInViewport({ ratio: 1 });
    const box = (await jump.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await expect.poll(async () => (await climbState(page))!.y).toBeGreaterThan(0.8);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.screenshot({ path: info.outputPath('climb-phone.png') });
    await page.locator('#climbLeave').tap();
    await expect(page.locator('#climb')).toBeHidden();
  } finally {
    await context.close();
  }
});

async function enterShared(page: Page, name: string): Promise<string> {
  await page.fill('#arrival-name', name);
  await page.locator('[name="arrival-kind"][value="red"]').check();
  await page.click('#world-submit');
  await expect(page.locator('#arrival')).toBeHidden({ timeout: 12_000 });
  return page.evaluate(() => window.deckoTest.get().activeRoom);
}

test('in a shared village everyone climbs the same tree, sees each other there, and the server checks the prize', async ({
  browser,
}, info) => {
  test.setTimeout(150_000);
  const first = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const second = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const a = await first.newPage();
    const b = await second.newPage();
    await a.goto('/?test&intro');
    await b.goto('/?test&intro');
    await a.click('#arrival-new');
    await a.fill('#world-name', '도토리 마을');
    const room = await enterShared(a, '풀잎');
    await b.click('#open-invite');
    await b.fill('#arrival-code', room);
    await b.click('#arrival-join');
    await enterShared(b, '민트');
    const peer = (page: Page, name: string) =>
      page.evaluate((name) => window.deckoTest.get().peers.find((p) => p.name === name) ?? null, name);

    // Dami lets residents of a shared village up the tree too.
    await walkToSquirrel(a);
    await a.keyboard.press('e');
    await expect(a.locator('#climbStart')).toBeVisible();
    await a.locator('#climbStart').click();
    await expect(a.locator('#climb')).toBeVisible();
    await a.keyboard.down('ArrowRight');
    await a.keyboard.down('ArrowUp');
    await expect.poll(async () => (await climbState(a))!.y).toBeGreaterThan(0.8);
    await a.keyboard.up('ArrowRight');
    await a.keyboard.up('ArrowUp');
    // The other resident sees the climber on the tree, not on the path.
    await expect.poll(async () => (await peer(b, '풀잎'))?.climb?.y ?? 0).toBeGreaterThan(0.5);

    await walkToSquirrel(b);
    await b.screenshot({ path: info.outputPath('shared-climb-village.png') });
    await b.keyboard.press('e');
    await b.locator('#climbStart').click();
    await expect(b.locator('#climb')).toBeVisible();
    await b.waitForTimeout(400);
    await b.screenshot({ path: info.outputPath('shared-climb-tree.png') });
    await expect.poll(async () => (await peer(a, '민트'))?.climb).toBeTruthy();

    // A climber dropped straight onto the crown gets nothing: the server saw no climb up there.
    const coins = await a.evaluate(() => window.deckoTest.get().coins);
    await a.evaluate(() => {
      const run = window.deckoTest.climb()!;
      Object.assign(run, { x: run.course.goal.x, y: run.course.top + 1.5, vx: 0, vy: 0, ground: -1, vine: -1 });
    });
    await expect(a.locator('#climb')).toBeHidden();
    await expect(a.locator('#note')).toContainText('너무 빨리');
    expect(await a.evaluate(() => window.deckoTest.get().coins)).toBe(coins);
    await expect.poll(async () => (await peer(b, '풀잎'))?.climb ?? null).toBeNull();

    // Esc brings the other climber back down too.
    await b.keyboard.press('Escape');
    await expect(b.locator('#climb')).toBeHidden();
    await expect.poll(async () => (await peer(a, '민트'))?.climb ?? null).toBeNull();
  } finally {
    await first.close();
    await second.close();
  }
});
