import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect, type Page, test } from '@playwright/test';
import { IDLE_SLEEP_MS, IDLE_WALK_HOME_MS } from '../../src/shared/content';
import { HARBOR, HARBOR_BOAT } from '../../src/shared/island';
import { houseMailbox } from '../../src/shared/mail';
import { ISLAND_DAY_MS, islandDayStart, SEASON_DAYS } from '../../src/shared/seasons';
import { pickPlace } from './map-input';

const MEADOW = { w: 192, h: 192 };

test('village forecast follows the active weather setting and returns focus to the world', async ({ page }) => {
  await boot(page, '/?test');
  await page.click('#forecastButton');
  await expect(page.locator('#forecastDays li')).toHaveCount(7);
  const today = page.locator('#forecastDays li').first();
  await expect(today.locator('.fc-icon')).toHaveAttribute(
    'data-wx',
    (await page.locator('#stage').getAttribute('data-weather'))!,
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('#field canvas')).toBeFocused();
  await openMenuItem(page, '#settings');
  await page.locator('#set-weather [value="snow"]').click();
  await page.locator('#set-time [value="dawn"]').click();
  await page.click('#closeModal');
  await page.click('#forecastButton');
  await expect(page.locator('#forecastDays li').filter({ hasText: '눈' })).toHaveCount(7);
});

test('the village sky crosses dawn and midnight and the HUD follows the calendar', async ({ page }) => {
  const start = islandDayStart(SEASON_DAYS - 1);
  const clockAt = async (hour: number, minute = 0) => {
    await page.clock.setFixedTime(start + ((hour * 60 + minute) * ISLAND_DAY_MS) / 1440);
  };
  await clockAt(3, 59);
  await boot(page, '/?test');
  for (const [hour, phase] of [
    [3, 'midnight'],
    [4, 'dawn'],
    [7, 'morning'],
    [11, 'day'],
    [17, 'evening'],
    [20, 'night'],
  ] as const) {
    await clockAt(hour + 0.25);
    await expect(page.locator('#stage')).toHaveAttribute('data-time', phase);
  }
  await expect(page.locator('#seasonLabel')).toHaveText('봄 28일');
  await clockAt(24);
  await expect(page.locator('#stage')).toHaveAttribute('data-time', 'midnight');
  await expect(page.locator('#seasonLabel')).toHaveText('여름 1일');
  await page.click('#forecastButton');
  await expect(page.locator('#forecastNote')).toHaveText('1년 차 여름 1일 · 심야 00:00');
  await expect(page.locator('#forecastDays li').nth(1)).toContainText('여름 2일');
});

async function boot(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden === true);
  // A failed image load would show up as Phaser's 64x64 placeholder.
  expect(await page.evaluate(() => window.deckoTest.imageSizes()['meadow-tile'])).toEqual(MEADOW);
}

async function holdKey(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

async function openMenuItem(page: Page, control: string): Promise<void> {
  await page.click('#menuToggle');
  await page.click(control);
}

async function enterShared(page: Page, name: string, kind: string): Promise<string> {
  await page.fill('#arrival-name', name);
  await page.locator(`[name="arrival-kind"][value="${kind}"]`).check();
  await page.click('#world-submit');
  await expect(page.locator('#arrival')).toBeHidden({ timeout: 12_000 });
  return page.evaluate(() => window.deckoTest.get().activeRoom);
}

async function createSolo(page: Page, title: string, name: string): Promise<void> {
  if (page.url().startsWith('file:')) {
    await page.click('#arrival-solo');
    await page.fill('#world-name', title);
    await page.fill('#arrival-name', name);
    await page.click('#world-submit');
  } else {
    await page.evaluate(
      ({ title, name }) => {
        const id = '1234567890abcdef1234567890abcdef';
        const worlds = JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}');
        worlds[id] = { mode: 'solo', id, title };
        localStorage.setItem('deckoland-worlds', JSON.stringify(worlds));
        localStorage.setItem(`deckoland-solo-${id}`, JSON.stringify({ name, map: { version: 1, seed: id } }));
      },
      { title, name },
    );
    await page.reload();
    await page.getByRole('button', { name: title, exact: true }).click();
  }
  await expect(page.locator('#arrival')).toBeHidden();
}

test('solo home: enter with real input, earn by the minute and leave @smoke', async ({ page }, testInfo) => {
  await page.clock.install();
  await boot(page, '/?test');
  // Record the renderer used for the visual evidence.
  testInfo.annotations.push({ type: 'renderer', description: await page.evaluate(() => window.deckoTest.renderer()) });
  const start = await page.evaluate(() => window.deckoTest.get().p);
  await holdKey(page, 'ArrowRight', 500);
  expect((await page.evaluate(() => window.deckoTest.get().p)).x).toBeGreaterThan(start.x + 20);

  // Restyle through the drawer.
  await openMenuItem(page, '#myDecko');
  await page.locator('#deckoStyleTab').click();
  await page.getByRole('button', { name: '긴형' }).click();
  await page.getByRole('button', { name: '새싹' }).click();
  await page.click('#saveStyle');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().kind)).toBe('blue');
  await expect(page.locator('#drawer')).toBeHidden();

  const coins = await page.evaluate(() => window.deckoTest.get().coins);
  expect(await page.evaluate(() => window.deckoTest.go(window.deckoTest.places.home!))).toBe(true);
  await page.waitForFunction(() => window.deckoTest.get().route === 0);
  await expect(page.locator('#actionLabel')).toHaveText('집에 들어가기');
  await page.keyboard.press('e');
  await expect(page.locator('#stage')).toHaveClass(/in-focus/);
  const income = page.getByRole('progressbar', { name: '다음 코인 적립' });
  const progress = async () => Number(await income.getAttribute('aria-valuenow'));
  await expect(income).toBeVisible();
  await expect(page.locator('#lvNum')).toHaveText('1');
  await page.clock.fastForward(30_000);
  await expect.poll(progress).toBeGreaterThanOrEqual(50);
  expect(await progress()).toBeLessThan(60);
  await expect(page.locator('#coinCount')).toHaveText(String(coins));
  await page.clock.fastForward(31_000);
  await expect(page.locator('#coinCount')).toHaveText(String(coins + 1));
  await expect.poll(progress).toBeLessThan(10);
  await expect(page.locator('#focusRoom')).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(page.locator('#coinCount')).toHaveText(String(coins + 2));
  await page.screenshot({ path: testInfo.outputPath('solo-home-income.png'), animations: 'disabled' });
  await page.getByRole('button', { name: '밖으로 나가기' }).click();
  await expect(page.locator('#stage')).not.toHaveClass(/in-focus/);
  await expect(income).toBeHidden();
  await expect(page.locator('#appGrowth')).toBeVisible();
  // Back in the village the earned balance stays visible without opening the menu.
  await expect(page.locator('#coinChip')).toBeVisible();
  await expect(page.locator('#coinCount')).toHaveText(String(await page.evaluate(() => window.deckoTest.get().coins)));
});

test('the camera pans past the map edge over painted sea and follows the walk back', async ({ page }, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  await page.click('#mapButton');
  await pickPlace(page, 'south');
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return p.y > 1180 && route === 0;
    },
    null,
    { timeout: 15_000 },
  );
  const near = await page.evaluate(() => window.deckoTest.get().cam!.y);
  await page.keyboard.down('ArrowDown');
  try {
    await page.waitForFunction(() => window.deckoTest.get().p.y > 1290, null, { timeout: 5000 });
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  const shore = await page.evaluate(() => {
    const { cam, scale, p } = window.deckoTest.get();
    const { y, h } = window.deckoTest.bounds;
    const canvas = document.querySelector<HTMLCanvasElement>('#field canvas')!;
    const pixel = canvas.getContext('2d')!.getImageData(Math.floor(canvas.width * 0.52), canvas.height - 4, 1, 1).data;
    return {
      cameraY: cam!.y,
      seaBelowMap: cam!.y + canvas.clientHeight / scale - (y + h),
      playerScreenY: ((p.y - cam!.y) * scale) / canvas.clientHeight,
      seaColored: pixel[2]! > pixel[0]! && pixel[3] === 255,
    };
  });
  expect(shore.cameraY).toBeGreaterThan(near + 12);
  expect(shore.seaBelowMap).toBeGreaterThan(35);
  expect(shore.playerScreenY).toBeLessThan(0.82);
  expect(shore.seaColored).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('south-coast.png') });

  await page.keyboard.down('ArrowUp');
  try {
    await page.waitForFunction(() => window.deckoTest.get().p.y < 1170, null, { timeout: 5000 });
  } finally {
    await page.keyboard.up('ArrowUp');
  }
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().cam!.y)).toBeLessThan(shore.cameraY - 20);
  await tapWorld(page, 510, 1235);
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return route === 0 && Math.hypot(p.x - 510, p.y - 1235) < 12;
    },
    null,
    { timeout: 5000 },
  );
});

test('idle solo Decko wakes on input and cancels its automatic walk home', async ({ page }, testInfo) => {
  await page.clock.install();
  await boot(page, '/?test');
  await clearDay(page);
  await tapWorld(page, 660, 475);
  await page.waitForFunction(() => window.deckoTest.get().p.x > 640 && window.deckoTest.get().route === 0);
  await page.clock.fastForward(IDLE_SLEEP_MS - 1000);
  expect(await page.evaluate(() => window.deckoTest.get().idle)).toBe('awake');
  await page.clock.fastForward(1000);
  await page.waitForFunction(() => window.deckoTest.avatar()?.faceTexture.startsWith('asleep-'));
  await page.screenshot({ path: testInfo.outputPath('idle-sleep.png') });

  const start = await page.evaluate(() => window.deckoTest.get().p.x);
  await holdKey(page, 'ArrowLeft', 360);
  expect(await page.evaluate(() => window.deckoTest.get().p.x)).toBeLessThan(start - 20);
  expect(await page.evaluate(() => window.deckoTest.avatar()?.faceTexture)).toMatch(/^eyes-/);
  await page.clock.fastForward(IDLE_SLEEP_MS);
  await page.waitForFunction(() => window.deckoTest.get().idle === 'sleeping');
  await page.clock.fastForward(IDLE_WALK_HOME_MS);
  await page.waitForFunction(() => window.deckoTest.get().idle === 'going-home');
  await page.keyboard.press('2');
  await expect(page.locator('#equipped')).toHaveText('괭이');
  expect(await page.evaluate(() => window.deckoTest.get())).toMatchObject({
    idle: 'awake',
    route: 0,
    autoWorking: false,
  });

  // Start over and let the solo Decko complete the return this time.
  await page.clock.fastForward(IDLE_SLEEP_MS);
  await page.waitForFunction(() => window.deckoTest.get().idle === 'sleeping');
  await page.clock.fastForward(IDLE_WALK_HOME_MS);
  await expect(page.getByRole('button', { name: '밖으로 나가기' })).toBeVisible();
  await expect(page.locator('#timer')).toBeHidden();
  await page.getByRole('button', { name: '밖으로 나가기' }).click();
  await expect(page.locator('#focusRoom')).toBeHidden();
  await expect(page.locator('#field canvas')).toBeFocused();
});

test('shared idle Decko walks home before showing work without coins or public coordinates', async ({
  browser,
}, testInfo) => {
  const first = await browser.newContext();
  const second = await browser.newContext();
  try {
    const a = await first.newPage();
    const b = await second.newPage();
    await a.clock.install();
    await boot(a, '/?test&intro');
    await boot(b, '/?test&intro');
    await a.click('#arrival-new');
    await a.fill('#world-name', '조용한 마을');
    const room = await enterShared(a, '풀잎', 'red');
    await b.click('#open-invite');
    await b.fill('#arrival-code', room);
    await b.click('#arrival-join');
    await enterShared(b, '민트', 'red');
    const goal = await a.evaluate(() =>
      [685, 729, 773].find((x) => window.deckoTest.groundAt({ x, y: 473 }) === 'grass'),
    );
    expect(goal).toBeDefined();
    await tapWorld(a, goal!, 473);
    await a.waitForFunction(() => window.deckoTest.get().p.x > 670 && window.deckoTest.get().route === 0);
    const start = await a.evaluate(() => window.deckoTest.get());
    const peer = () => b.evaluate(() => window.deckoTest.get().peers.find((p) => p.name === '풀잎'));

    await a.clock.fastForward(IDLE_SLEEP_MS);
    await expect.poll(peer).toMatchObject({ sleeping: true, busy: false, x: expect.any(Number) });
    await a.clock.fastForward(IDLE_WALK_HOME_MS);
    await a.waitForFunction((from) => {
      const s = window.deckoTest.get();
      return s.idle === 'going-home' && s.p.x < from - 24;
    }, start.p.x);
    await expect(a.locator('#focusRoom')).toBeHidden();
    await expect(a.getByRole('progressbar', { name: '다음 코인 적립' })).toBeVisible();
    await expect(b.locator('#home-income')).toBeHidden();
    await expect(a.locator('#timer')).toBeHidden();
    await expect.poll(peer).toMatchObject({ busy: true, autoWorking: true, x: undefined, y: undefined });
    await a.clock.fastForward(61_000);
    expect(await a.evaluate(() => window.deckoTest.get())).toMatchObject({
      autoWorking: true,
      coins: start.coins,
      start: 0,
    });
    await a.screenshot({ path: testInfo.outputPath('idle-working.png') });
    await a.keyboard.press('e');
    await expect(a.locator('#focusRoom')).toBeHidden();
    await expect.poll(peer).toMatchObject({ busy: false, x: 448, y: 435 });
  } finally {
    await first.close();
    await second.close();
  }
});

test('shared space: two players meet, chat and see the same ground edits', async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const first = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'Asia/Seoul' });
  const second = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: 'America/Los_Angeles',
  });
  const a = await first.newPage();
  const b = await second.newPage();
  await b.addInitScript((offset) => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + offset;
  }, 4 * ISLAND_DAY_MS);
  await boot(a, '/?test&intro');
  await a.click('#arrival-new');
  await a.fill('#world-name', '봄 강변');
  const room = await enterShared(a, '덱코', 'red');
  await expect.poll(() => a.evaluate(() => window.deckoTest.get().visibleHomes)).toEqual([0]);
  expect(await a.evaluate(() => window.deckoTest.clear(-982, 372))).toBe(true);
  await boot(b, '/?test&intro');
  await b.click('#open-invite');
  await b.fill('#arrival-code', room);
  await b.click('#arrival-join');
  await enterShared(b, '민트', 'blue');
  await expect.poll(() => a.evaluate(() => window.deckoTest.get().visibleHomes)).toEqual([0, 1]);
  expect(await a.evaluate(() => window.deckoTest.clear(-982, 372))).toBe(false);
  expect(await b.evaluate(() => window.deckoTest.get().kind)).toBe('blue');
  expect(await a.evaluate(() => window.deckoTest.get().slot)).toBe(0);
  expect(await b.evaluate(() => window.deckoTest.get().slot)).toBe(1);
  await expect.poll(() => a.evaluate(() => window.deckoTest.get().peers.map((p) => p.name))).toEqual(['민트']);
  await expect(a.locator('#spaceCount')).toHaveText('2/6');

  await expect(b.locator('#seasonLabel')).toHaveText((await a.locator('#seasonLabel').textContent())!);

  // Player two walks from the orchard to player one's door and waves.
  expect(await b.evaluate(() => window.deckoTest.go({ x: 470, y: 440 }))).toBe(true);
  await expect(b.locator('#wave')).toBeVisible({ timeout: 30_000 });
  await b.waitForFunction(() => window.deckoTest.get().route === 0);
  await b.click('#wave');
  await expect(a.locator('#spaceEvent')).toContainText('민트님이 인사했어요.');
  await a.screenshot({ path: testInfo.outputPath('shared-meet.png') });

  // A new room is empty until the first message. Chat from the second player shows as a badge on the first.
  await b.keyboard.press('/');
  await expect(b.locator('#chatInput')).toBeFocused();
  await expect(b.getByRole('log', { name: '채팅 기록' })).toHaveText('아직 나눈 대화가 없어요.');
  await b.locator('#chatInput').fill('같은 마을에서 안녕');
  await b.locator('#chatInput').press('Enter');
  await expect(b.locator('#log')).toContainText('같은 마을에서 안녕');
  await expect(b.locator('#log')).not.toContainText('아직 나눈 대화가 없어요.');
  await expect(b.locator('#log strong')).toHaveText('민트 (나)');
  await expect(b.locator('#speech .mine')).toHaveText('같은 마을에서 안녕');
  await expect(a.locator('#speech .speech-bubble')).toHaveText('같은 마을에서 안녕');
  await a.screenshot({ path: testInfo.outputPath('shared-speech.png') });
  await b.screenshot({ path: testInfo.outputPath('my-speech.png') });
  const unreadChat = a.getByRole('button', { name: '채팅, 읽지 않은 메시지 1개' });
  await expect(unreadChat.locator('#unread')).toBeVisible();
  await expect(a.locator('#menuToggle #unread')).toHaveCount(0);
  await unreadChat.click();
  await expect(a.locator('#chatInput')).toBeFocused();
  await expect(a.locator('#log')).toContainText('같은 마을에서 안녕');
  await expect(a.locator('#log strong')).toHaveText('민트');
  await expect(a.locator('#log time')).toHaveText(/^\d\d:\d\d$/);
  await expect(a.locator('#log time')).toHaveAttribute(
    'datetime',
    (await b.locator('#log time').getAttribute('datetime'))!,
  );
  await expect(a.locator('#unread')).toBeHidden();
  await a.keyboard.press('Escape');

  await b.keyboard.press('Escape');
  await expect(b.locator('#chat')).toBeHidden();
  await expect(b.locator('#field canvas')).toBeFocused();
  const shop = await b.evaluate(() => window.deckoTest.places.shop!);
  expect(await b.evaluate((door) => window.deckoTest.go(door), shop)).toBe(true);
  await b.waitForFunction((door) => {
    const { p, route } = window.deckoTest.get();
    return route === 0 && Math.hypot(p.x - door.x, p.y - door.y) < 8;
  }, shop);
  await expect(b.locator('#speech .mine')).toHaveCount(0, { timeout: 6500 });
  await expect(a.locator('#speech .speech-bubble')).toHaveCount(0);
  await b.keyboard.press('e');
  await expect(b.getByRole('dialog', { name: '상점' })).toBeVisible();
  await b.locator('#shopItems [value="path-kit"]').click();
  await b.locator('#shopBuy').click();
  await b.locator('#closeModal').click();
  await b.locator('#islandBagButton').click();
  await b.locator('#bagSlots [data-bag-cell]:has([data-item="path"])').click();
  await b.locator('#bagSlots [data-bag-cell="2"]').click();
  await b.locator('#closeModal').click();
  await b.keyboard.press('3');
  await expect(b.locator('#equipped')).toHaveText('흙길');
  const patch = await b.evaluate((door) => {
    for (const dy of [70, 106, 142]) {
      for (const dx of [0, 44, -44, 88, -88]) {
        const patch = { x: door.x + dx, y: door.y + dy };
        if (window.deckoTest.canLayPath(patch)) return patch;
      }
    }
  }, shop);
  expect(patch).toBeDefined();
  await tapWorld(b, patch!.x, patch!.y);
  await expect.poll(() => a.evaluate((p) => window.deckoTest.groundAt(p), patch!)).toBe('path');

  // Disconnecting removes presence, but the house and the resident remain in the roster.
  await openMenuItem(b, '#worldSelect');
  await openMenuItem(a, '#residents');
  await expect(a.locator('#residentList li').filter({ hasText: '민트' })).toContainText('오프라인');
  expect(await a.evaluate(() => window.deckoTest.get().visibleHomes)).toEqual([0, 1]);
  await a.screenshot({ path: testInfo.outputPath('resident-roster.png') });
  await a.click('#closeModal');
  // The room's path never enters the solo save. Reopening the shared world restores it.
  await openMenuItem(a, '#worldSelect');
  await createSolo(a, '내 첫 마을', '덱코');
  await expect(a.locator('#netState')).toHaveText('혼자 월드');
  expect(await a.evaluate((p) => window.deckoTest.groundAt(p), patch!)).not.toBe('path');
  await boot(a, '/?test&intro');
  await expect(a.getByRole('heading', { name: '마을 선택', exact: true })).toBeVisible();
  await a.getByRole('button', { name: '봄 강변 내가 만든 마을 · 덱코' }).click();
  await expect(a.locator('#arrival')).toBeHidden();
  expect(await a.evaluate(() => window.deckoTest.get().slot)).toBe(0);
  expect(await a.evaluate((p) => window.deckoTest.groundAt(p), patch!)).toBe('path');
  await b.reload();
  await b.getByRole('button', { name: '봄 강변 참가한 마을 · 민트' }).click();
  await expect(b.locator('#arrival')).toBeHidden();
  expect(await b.evaluate(() => window.deckoTest.get().slot)).toBe(1);
  await first.close();
  await second.close();
});

async function tapWorld(page: Page, x: number, y: number): Promise<void> {
  const p = await page.evaluate(
    ({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    },
    { x, y },
  );
  await page.mouse.click(p.x, p.y);
}

async function clearDay(page: Page): Promise<void> {
  await openMenuItem(page, '#settings');
  await page.locator('#set-weather [value="clear"]').click();
  await page.locator('#set-time [value="day"]').click();
  await page.click('#closeModal');
  await expect(page.locator('#weatherIcon')).toHaveAttribute('data-wx', 'clear');
}

test('directional steps stay grounded, including at a stop on a HiDPI canvas', async ({
  browser,
  baseURL,
}, testInfo) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  try {
    const page = await context.newPage();
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await boot(page, '/?test');
    await clearDay(page);
    await expect(page.locator('#field canvas')).toHaveAttribute('width', '2560');
    const door = await page.evaluate(() => window.deckoTest.get().p);
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(
      ({ x, y }) => {
        const actor = window.deckoTest.avatar();
        const { p } = window.deckoTest.get();
        // Walk into the meadow so the later up/W probes don't run into the house.
        return p.x > x + 45 && p.y > y + 45 && actor?.view === 'right' && actor.frame.endsWith('-1');
      },
      door,
      { timeout: 10_000 },
    );
    await page.screenshot({ path: testInfo.outputPath('decko-right.png'), scale: 'css' });
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowDown');
    await page.waitForFunction(() => window.deckoTest.avatar()?.frame.endsWith('-0'), null, { timeout: 10_000 });
    const sample = await page.evaluate(() => ({ actor: window.deckoTest.avatar()!, state: window.deckoTest.get() }));
    expect(sample.actor.y).toBe(sample.state.p.y);
    expect(sample.actor.depth).toBe(sample.state.p.y);
    expect(Math.abs(sample.actor.y - sample.actor.shadowY)).toBeLessThan(3);
    expect(sample.state.waterBursts).toBe(0);
    await page.keyboard.down('ArrowLeft');
    await page.waitForFunction(() => window.deckoTest.avatar()?.view === 'left', null, { timeout: 10_000 });
    await page.keyboard.up('ArrowLeft');
    const beforeUp = await page.evaluate(() => window.deckoTest.get().p.y);
    await page.keyboard.down('ArrowUp');
    await page.waitForFunction((y) => window.deckoTest.get().p.y < y - 12, beforeUp, { timeout: 10_000 });
    expect(await page.evaluate(() => window.deckoTest.avatar()?.view)).toBe('left');
    await page.keyboard.up('ArrowUp');
    await page.screenshot({ path: testInfo.outputPath('decko-left.png'), scale: 'css' });
    const y = await page.evaluate(() => window.deckoTest.get().p.y);
    // Chromium's keyboard API doesn't change the OS layout. Probe the browser event produced by a Korean W key.
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'ㅈ', isComposing: true })),
    );
    await page.waitForFunction((startY) => window.deckoTest.get().p.y < startY - 10, y, { timeout: 10_000 });
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' })));
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('the minimap opens the island map, and shore fishing adds a saved fish to the bag', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const key = 'decko-village-riverside-v2';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ fish: 4, catches: { minnow: 2 } }));
  });
  await boot(page, '/?test');
  await clearDay(page);
  await expect(page.getByRole('navigation', { name: '도구 슬롯' })).toBeVisible();
  await page.getByRole('button', { name: '전체 지도 열기' }).click();
  await expect(page.getByRole('heading', { name: '섬 지도' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('island-map.png') });
  await pickPlace(page, 'north');
  expect((await page.evaluate(() => window.deckoTest.get().p)).y).toBeGreaterThan(0); // No teleport.
  await page.waitForFunction(() => window.deckoTest.get().p.y < -260 && window.deckoTest.get().route === 0);
  await page.keyboard.press('n');
  await pickPlace(page, 'south');
  await page.waitForFunction(() => window.deckoTest.get().p.y > 1170 && window.deckoTest.get().route === 0, null, {
    timeout: 23_000,
  });
  await page.getByRole('button', { name: '낚싯대' }).click();
  // Walk towards the shoreline so this click lands above the toolbar regardless of viewport rounding.
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => window.deckoTest.get().p.y > 1270, null, { timeout: 3500 });
  await page.keyboard.up('ArrowDown');
  await page.waitForTimeout(320);
  // The bobber is interactive in the bite window.
  const before = await page.evaluate(() => window.deckoTest.get().scale);
  // The clock is pinned only for this real cast/reel; world movement and input stay real.
  await page.evaluate(
    (epoch) => {
      Date.now = () => epoch;
    },
    // All nine integer coordinates within one pixel of the projected
    // float give a clownfish at this instant, even on fractional zoom.
    islandDayStart(0) + ISLAND_DAY_MS / 2 + 3525,
  );
  await tapWorld(page, 510, 1350);
  await page.waitForFunction(() => window.deckoTest.get().fishing, null, { timeout: 7000 });
  expect(await page.evaluate(() => window.deckoTest.get().fishing)).toMatchObject({ species: 'clownfish' });
  const biteAt = await page.evaluate(() => window.deckoTest.get().fishing!.biteAt);
  await page.evaluate((epoch) => {
    Date.now = () => epoch;
  }, biteAt + 1);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().scale)).toBeGreaterThan(before * 1.04);
  await expect(page.locator('#actionLabel')).toHaveText('입질! 낚아채기', { timeout: 9000 });
  await page.screenshot({ path: testInfo.outputPath('shore-bite.png') });
  await page.keyboard.press('e');
  await expect(page.locator('#note[data-catch]')).toHaveText('흰동가리 한 마리를 잡았어요!');
  await page.keyboard.press('q');
  await expect(page.locator('#bagFish')).toHaveText('5');
  await page.getByRole('button', { name: '낚시 수첩' }).click();
  await expect(page.getByRole('dialog', { name: '낚시 수첩' })).toBeVisible();
  await expect(page.locator('[data-panel="bag"]')).toBeHidden();
  await expect(page.locator('#emptyPond')).toBeHidden();
  await expect(page.locator('#fishingCatches li').nth(0)).toHaveText('흰동가리 · 바다1마리');
  await expect(page.locator('#fishingCatches')).toContainText('피라미 · 강2마리');
  await expect(page.locator('#fishingCatches')).toContainText('예전에 잡은 물고기2마리');
  await page.screenshot({ path: testInfo.outputPath('fishing-journal.png') });
  await page.reload();
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  await page.click('#bagButton');
  await expect(page.locator('#bagFish')).toHaveText('5');
  await page.getByRole('button', { name: '낚시 수첩' }).click();
  await expect(page.locator('#fishingCatches')).toContainText('흰동가리 · 바다1마리');
  await expect(page.locator('#fishingCatches')).toContainText('피라미 · 강2마리');
});

test('shape changes preserve the dye, and dragging a Decko squishes its body without resizing its eyes', async ({
  page,
}, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  await openMenuItem(page, '#myDecko');
  await page.locator('#deckoStyleTab').click();
  await expect(page.locator('#avatarColor-custom')).toBeVisible();
  await page.locator('#avatarColor-custom').fill('#a64caf');
  await page.getByRole('button', { name: '납작형' }).click();
  await expect(page.locator('#avatarColor-custom')).toHaveValue('#a64caf');
  await page.click('#saveStyle');
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.get()))
    .toMatchObject({ kind: 'green', color: '#a64caf' });
  const before = await page.evaluate(() => {
    const s = window.deckoTest.get();
    return {
      p: s.p,
      x: (s.p.x - s.cam!.x) * s.scale,
      y: (s.p.y - 24 - s.cam!.y) * s.scale,
      actor: window.deckoTest.avatar()!,
    };
  });
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x + 19, before.y + 16, { steps: 4 });
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.avatar()))
    .toMatchObject({ grabbed: true, faceWidth: before.actor.faceWidth });
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.avatar()!.width))
    .toBeGreaterThan(before.actor.width * 1.05);
  await page.screenshot({ path: testInfo.outputPath('decko-squish.png') });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.deckoTest.avatar()!.width)).toBeCloseTo(before.actor.width, 1);
  expect((await page.evaluate(() => window.deckoTest.get())).p).toEqual(before.p);
});

test('hands, hoe and path change the village beyond the old farm and survive a reload', async ({ page }, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  const modeAt = (x: number, y: number, timeout?: number) =>
    expect.poll(() => page.evaluate((p) => window.deckoTest.groundAt(p), { x, y }), { timeout });
  await modeAt(440, 522).toBe('weed');
  await tapWorld(page, 440, 522);
  await modeAt(440, 522).toBe('grass');

  await page.keyboard.press('3');
  await expect(page.locator('#equipped')).toHaveText('흙길');
  await expect(page.locator('#toolBar')).toBeVisible();
  await tapWorld(page, 528, 486);
  await modeAt(528, 486).toBe('path');
  await tapWorld(page, 572, 486);
  await modeAt(572, 486).toBe('path');
  await page.getByRole('button', { name: '괭이' }).click();
  await expect(page.getByRole('button', { name: '괭이' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#field canvas')).toBeFocused();
  await tapWorld(page, 528, 522);
  await modeAt(528, 522).toBe('soil');
  await tapWorld(page, 528, 522);
  await modeAt(528, 522).toBe('seed');

  await page.keyboard.press('Escape');
  await expect(page.locator('#equipped')).toHaveText('맨손');
  await tapWorld(page, 484, 37); // Tap an apple in the canopy, not a fixed action menu.
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().fruit), { timeout: 15_000 }).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('fruit-picked.png') });
  await page.reload();
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  await modeAt(440, 522).toBe('grass');
  await modeAt(528, 486).toBe('path');
  await modeAt(572, 486).toBe('path');
  await page.click('#bagButton');
  await expect(page.locator('#bagFruit')).toHaveText('1');
  await expect(page.locator('#bagSeeds')).toHaveText('11');
  await page.click('#closeModal');
  await modeAt(528, 522, 20_000).toBe('ready');
  await page.screenshot({ path: testInfo.outputPath('player-made-path-and-bed.png') });
  await tapWorld(page, 528, 522);
  await modeAt(528, 522).toBe('soil');
  expect(await page.evaluate(() => window.deckoTest.get().harvest)).toBe(1);
  await page.keyboard.press('3');
  await tapWorld(page, 528, 486);
  await modeAt(528, 486).toBe('grass');
});

test('first arrivals choose a Decko, create a space and join from its invitation @smoke', async ({
  browser,
  baseURL,
}, testInfo) => {
  const first = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  const guest = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await first.grantPermissions(['clipboard-read', 'clipboard-write']);
    const host = await first.newPage();
    await boot(host, '/?test&intro');
    await expect(host.locator('#arrival')).toBeVisible();
    await host.click('#arrival-new');
    await host.fill('#world-name', '강 너머');
    await enterShared(host, '새싹', 'yellow');
    expect(await host.evaluate(() => window.deckoTest.get().kind)).toBe('yellow');
    expect(await host.evaluate(() => window.deckoTest.get().map)).toMatchObject({ version: 6 });
    await expect(host.locator('#quickSlots [data-empty]')).toHaveCount(5);
    expect(await host.evaluate(() => window.deckoTest.get().pocket.benches)).toBe(0);
    await openMenuItem(host, '#villageShare');
    await expect(host.getByRole('dialog', { name: '마을 공유' })).toBeVisible();
    await host.click('#copyInvite');
    await expect(host.locator('#inviteStatus')).toHaveText('초대 링크를 복사했어요.');
    const link = new URL(await host.evaluate(() => navigator.clipboard.readText()));
    expect(link.hash).toMatch(/^#space=[0-9a-f]{32}$/);
    link.search = '?test&intro';
    await host.click('#closeModal');

    const visitor = await guest.newPage();
    await boot(visitor, link.href);
    await expect(visitor.locator('#arrival-code')).toHaveValue(link.hash.slice(7));
    await visitor.screenshot({ path: testInfo.outputPath('arrival-narrow.png'), animations: 'disabled' });
    await visitor.click('#arrival-join');
    await enterShared(visitor, '풀잎', 'green');
    await expect.poll(() => host.evaluate(() => window.deckoTest.get().peers[0]?.name)).toBe('풀잎');
    await expect(visitor.locator('#arrival')).toBeHidden();
    expect(await visitor.evaluate(() => window.deckoTest.get().kind)).toBe('green');
    expect(await visitor.evaluate(() => document.activeElement?.parentElement?.id)).toBe('field');
    const sharedPond = await host.evaluate(() => window.deckoTest.places.pond);
    expect(await visitor.evaluate(() => window.deckoTest.places.pond)).toEqual(sharedPond);
    const before = await host.evaluate(() => window.deckoTest.get().p.x);
    await holdKey(host, 'd', 330);
    expect(await host.evaluate(() => window.deckoTest.get().p.x)).toBeGreaterThan(before + 10);
    await openMenuItem(host, '#worldSelect');
    await expect(host.locator('#arrival-new')).toBeVisible();
    await host.getByRole('button', { name: '강 너머 내가 만든 마을 · 새싹' }).click();
    await expect(host.locator('#arrival')).toBeHidden();
    expect(await host.evaluate(() => window.deckoTest.places.pond)).toEqual(sharedPond);
  } finally {
    await first.close();
    await guest.close();
  }
});

test('boat travel lands new and returning residents at the harbor', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const owner = await browser.newContext({ baseURL });
  const visitor = await browser.newContext({ baseURL });
  const newcomer = await browser.newContext({ baseURL });
  try {
    const host = await owner.newPage();
    await boot(host, '/?test&intro');
    await host.click('#arrival-new');
    await host.fill('#world-name', '내 마을');
    const room = await enterShared(host, '풀잎', 'blue');
    await openMenuItem(host, '#worldSelect');
    await expect(host.locator('#arrival-new')).toBeVisible();
    await expect(host.locator('#arrival-solo')).toBeHidden();
    await host.getByRole('button', { name: '내 마을 내가 만든 마을 · 풀잎' }).click();
    await expect(host.locator('#arrival')).toBeHidden();
    const guest = await visitor.newPage();
    await boot(guest, `/?test&intro#space=${room}`);
    await guest.click('#arrival-join');
    await enterShared(guest, '새싹', 'green');
    await openMenuItem(guest, '#worldSelect');
    await expect(guest.locator('#arrival-new')).toBeVisible();
    await guest.click('#arrival-new');
    await guest.fill('#world-name', '새싹 마을');
    await enterShared(guest, '새싹', 'green');
    expect(await guest.evaluate(() => window.deckoTest.go(window.deckoTest.places.harbor!))).toBe(true);
    await expect(guest.locator('#actionLabel')).toHaveText('다른 마을 가기', { timeout: 35_000 });
    await tapWorld(guest, HARBOR_BOAT.x + HARBOR_BOAT.w / 2, HARBOR_BOAT.y + HARBOR_BOAT.h / 2);
    await expect(guest.getByRole('dialog', { name: '다른 마을로 가기' })).toBeVisible();
    await guest.fill('#harborCode', '잘못된 링크');
    await guest.locator('#harborInvite button').click();
    await expect(guest.locator('#harborStatus')).toContainText('초대 링크나 마을 코드를 확인해 주세요.');
    expect(await guest.evaluate(() => window.deckoTest.get().netStatus)).toBe('online');
    await guest.locator('#harborVisits').getByRole('button', { name: '내 마을' }).click();
    await expect(guest.locator('#arrival')).toBeHidden();
    expect(await guest.evaluate(() => window.deckoTest.get().activeRoom)).toBe(room);
    expect(await guest.evaluate(() => window.deckoTest.get().p)).toEqual({ ...HARBOR });
    await expect
      .poll(() => host.evaluate(() => window.deckoTest.get().peers.find((p) => p.name === '새싹')?.x))
      .toBe(HARBOR.x);
    const other = await newcomer.newPage();
    await boot(other, '/?test&intro');
    await other.click('#arrival-new');
    await other.fill('#world-name', '처음 마을');
    await enterShared(other, '달', 'red');
    expect(await other.evaluate(() => window.deckoTest.go(window.deckoTest.places.harbor!))).toBe(true);
    await expect(other.locator('#actionLabel')).toHaveText('다른 마을 가기', { timeout: 35_000 });
    await other.keyboard.press('e');
    await other.fill('#harborCode', room);
    await other.locator('#harborInvite button').click();
    await expect(other.getByRole('button', { name: '주민으로 참가' })).toBeVisible();
    expect(await enterShared(other, '달', 'red')).toBe(room);
    expect(await other.evaluate(() => window.deckoTest.get().p)).toEqual({ ...HARBOR });
  } finally {
    await owner.close();
    await visitor.close();
    await newcomer.close();
  }
});

test('legacy local saves and resident tokens still open from the world library', async ({ page }) => {
  await boot(page, '/?test&intro');
  await page.click('#arrival-new');
  await page.fill('#world-name', '봄 강가');
  const room = await enterShared(page, '풀잎', 'blue');
  await openMenuItem(page, '#worldSelect');
  await page.evaluate((room) => {
    const legacyKey = 'decko-village-riverside-v2';
    const entry = JSON.parse(localStorage.getItem('deckoland-worlds')!)[room];
    localStorage.setItem(`${legacyKey}-room-tokens`, JSON.stringify({ [`${room}|${entry.name}`]: entry.token }));
    localStorage.setItem(
      legacyKey,
      JSON.stringify({
        name: entry.name,
        roof: 'mint',
        coins: 27,
        messages: [
          { who: '나', text: '내 기록' },
          { who: '노랑', text: '예전 자동 답장' },
        ],
      }),
    );
    localStorage.removeItem('deckoland-worlds');
  }, room);
  await page.reload();
  await page.getByRole('button', { name: '내 첫 마을', exact: true }).click();
  expect(await page.evaluate(() => window.deckoTest.get().coins)).toBe(27);
  await expect(page.locator('#coinCount')).toHaveText('27');
  expect(await page.evaluate(() => window.deckoTest.get().roof)).toBe('mint');
  await page.keyboard.press('/');
  await expect(page.locator('#log')).toContainText('내 기록');
  await expect(page.locator('#log')).not.toContainText('예전 자동 답장');
  await page.keyboard.press('Escape');
  await openMenuItem(page, '#worldSelect');
  await page.getByRole('button', { name: `공유 마을 ${room.slice(0, 6)} 저장된 마을` }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.get().slot)).toBe(0);
  expect(await page.evaluate(() => window.deckoTest.get().kind)).toBe('blue');
});

test('quick chat focuses the composer without moving or leaking shortcuts into the world', async ({ page }) => {
  await boot(page, '/?test');
  const canvas = page.locator('#field canvas');
  const toggle = page.getByRole('button', { name: '채팅', exact: true });
  const message = page.locator('#chatInput');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  // Opening while holding a movement key stops the character and doesn't type the opening slash.
  await page.keyboard.down('d');
  await page.keyboard.press('/');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(message).toBeFocused();
  await expect(message).toHaveValue('');
  const stopped = await page.evaluate(() => window.deckoTest.get().p);
  await page.keyboard.up('d');
  await holdKey(page, 'ArrowRight', 250);
  await page.keyboard.type('wasd/e');
  await expect(message).toHaveValue('wasd/e');
  expect(await page.evaluate(() => window.deckoTest.get().p)).toEqual(stopped);

  await page.keyboard.press('Escape');
  await expect(canvas).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await holdKey(page, 'd', 300);
  expect((await page.evaluate(() => window.deckoTest.get().p)).x).toBeGreaterThan(stopped.x + 10);

  await page.keyboard.press('m');
  await page.keyboard.press('/');
  await expect(page.locator('#drawer')).toBeVisible();
  await expect(page.locator('#chat')).toBeHidden();
  await page.keyboard.press('Escape');
  await toggle.click();
  await expect(message).toBeFocused();
  await expect(message).toHaveValue('wasd/e');
  await page.keyboard.press('Enter');
  await expect(page.locator('#log')).toContainText('wasd/e');
  await expect(page.locator('#speech .mine')).toHaveText('wasd/e');
  const when = (await page.locator('#log time').getAttribute('datetime'))!;
  await expect(message).toHaveValue('');
  await toggle.click();
  await expect(canvas).toBeFocused();
  await page.reload();
  await toggle.click();
  await expect(page.locator('#log time')).toHaveAttribute('datetime', when);
  await expect(page.locator('#speech .mine')).toHaveCount(0);
});

test('touch: the chat tap target and composer work in a narrow viewport', async ({ browser, baseURL }, testInfo) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await boot(page, '/?test');
    const toggle = page.getByRole('button', { name: '채팅', exact: true });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    // The coin chip shares the top row and must not crowd the weather readout off a phone screen.
    await expect(page.locator('#coinChip')).toBeInViewport({ ratio: 1 });
    const coin = (await page.locator('#coinChip').boundingBox())!;
    const readout = (await page.locator('#forecastButton').boundingBox())!;
    expect(coin.x).toBeGreaterThanOrEqual(readout.x + readout.width);
    await toggle.tap();
    const message = page.locator('#chatInput');
    await expect(message).toBeFocused();
    await message.fill('안녕!');
    await page.getByRole('button', { name: '보내기' }).tap();
    await expect(page.locator('#log')).toContainText('안녕!');
    await page.screenshot({ path: testInfo.outputPath('touch-quick-chat.png') });
    await page.getByRole('button', { name: '채팅 닫기' }).tap();
    await expect(page.locator('#field canvas')).toBeFocused();
  } finally {
    await context.close();
  }
});

test('a saved solo island keeps its rendered map and edits after reload', async ({ page }, testInfo) => {
  await boot(page, '/?test&intro');
  const originalPond = await page.evaluate(() => window.deckoTest.places.pond);
  await createSolo(page, '새봄 섬', '새봄');
  await clearDay(page);
  const pond = await page.evaluate(() => window.deckoTest.places.pond!);
  expect(pond).not.toEqual(originalPond);
  expect(await page.evaluate(({ x, y }) => window.deckoTest.clear(x, y - 50), pond)).toBe(false);

  const patch = await page.evaluate(() =>
    [528, 572, 616, 660].map((x) => ({ x, y: 486 })).find((p) => window.deckoTest.groundAt(p) === 'grass'),
  );
  expect(patch).toBeDefined();
  await page.keyboard.press('3');
  await tapWorld(page, patch!.x, patch!.y);
  await expect.poll(() => page.evaluate((p) => window.deckoTest.groundAt(p), patch!)).toBe('path');
  await boot(page, '/?test&intro');
  await page.getByRole('button', { name: '새봄 섬', exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.places.pond)).toEqual(pond);
  expect(await page.evaluate((p) => window.deckoTest.groundAt(p), patch!)).toBe('path');

  await page.click('#mapButton');
  const map = page.locator('#fullMap');
  await expect(map).toBeVisible();
  const bankPixel = await map.evaluate((canvas: HTMLCanvasElement, pond) => {
    const bounds = window.deckoTest.bounds;
    const scale = Math.min((canvas.width - 12) / bounds.w, (canvas.height - 12) / bounds.h);
    const x = (canvas.width - bounds.w * scale) / 2 + (pond.x - bounds.x) * scale;
    const y = (canvas.height - bounds.h * scale) / 2 + (pond.y - bounds.y) * scale;
    // Sample the far half of the pond, including points clear of the label at this map scale.
    const g = canvas.getContext('2d')!;
    const sea = g.getImageData(1, 1, 1, 1).data;
    const water = [0, 34, -34, 60, -60].some((dx) =>
      [30, 45, 60, 75, 90, 105].some((dy) => {
        const [r, green, blue] = g.getImageData(Math.round(x + dx * scale), Math.round(y - dy * scale), 1, 1).data;
        return r === sea[0] && green === sea[1] && blue === sea[2];
      }),
    );
    return { x: (x * canvas.clientWidth) / canvas.width, y: (y * canvas.clientHeight) / canvas.height, water };
  }, pond);
  expect(bankPixel.water).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('generated-island-map.png'), animations: 'disabled' });
  await map.click({ position: { x: bankPixel.x, y: bankPixel.y } });
  await page.waitForFunction(
    ({ x, y }) => {
      const { p, route } = window.deckoTest.get();
      return route === 0 && Math.hypot(p.x - x, p.y - y) < 10;
    },
    pond,
    { timeout: 15_000 },
  );
  await page.screenshot({ path: testInfo.outputPath('generated-pond.png') });
});

test('short viewport: first arrival validation and plaza chat return keyboard focus to the world', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 240 });
  await boot(page, '/?test&intro');
  await page.click('#open-invite');
  const code = page.locator('#arrival-code');
  await code.fill('잘못된 링크');
  await page.keyboard.press('Enter');
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#arrival-status')).toHaveText('초대 링크나 마을 코드를 확인해 주세요.');
  await code.fill('다른 링크');
  await expect(code).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#arrival-status')).toBeEmpty();
  await page.keyboard.press('Escape');
  await expect(page.locator('#open-invite')).toBeFocused();
  await page.click('#arrival-new');
  const title = page.locator('#world-name');
  const name = page.locator('#arrival-name');
  await expect(title).toBeFocused();
  await title.fill('숲 끝');
  await name.fill('   ');
  await page.keyboard.press('Enter');
  expect(await name.evaluate((e: HTMLInputElement) => e.validationMessage)).toBe('이름을 입력해 주세요.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#arrival-new')).toBeFocused();
  await createSolo(page, '숲 끝', '풀잎');
  await page.click('#mapButton');
  await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.click('#menuToggle');
  await expect(page.locator('[data-panel="menu"] [data-go]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.click('#mapButton');
  await pickPlace(page, 'plaza');
  await expect(page.locator('#actionLabel')).toHaveText('채팅 열기', { timeout: 15_000 });
  await page.keyboard.press('e');
  const close = page.locator('#chatClose');
  const log = page.getByRole('log', { name: '채팅 기록' });
  await expect(close).toBeFocused();
  await expect(log).toHaveText('아직 나눈 대화가 없어요.');
  await page.keyboard.press('Tab');
  await expect(log).toBeFocused();
  await page.keyboard.press('Tab');
  const message = page.locator('#chatInput');
  await expect(message).toBeFocused();
  await message.fill('광장에서 안녕');
  await message.dispatchEvent('compositionstart');
  await page.keyboard.press('Escape');
  await expect(message).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(log).not.toContainText('광장에서 안녕');
  await message.dispatchEvent('compositionend');
  await page.keyboard.press('Enter');
  await expect(log).toContainText('광장에서 안녕');
  for (let i = 1; i < 8; i++) {
    await message.fill(`기록 ${i}`);
    await page.keyboard.press('Enter');
  }
  await expect(log.locator('strong')).toHaveCount(8);
  await expect(log.locator('strong').first()).toHaveText(/나\)?$/);
  await expect(log.locator('time')).toHaveCount(8);
  await log.focus();
  const bottom = await log.evaluate((el) => el.scrollTop);
  expect(bottom).toBeGreaterThan(0);
  await page.keyboard.press('Home');
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(message).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: '보내기' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  const canvas = page.locator('#field canvas');
  await expect(canvas).toBeFocused();
  await expect(canvas).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('e');
  await close.click();
  await expect(canvas).toBeFocused();
});

test('the orchard shares the same surface and the map marker walks there', async ({ page }, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  await expect(page.getByRole('button', { name: '과수원' })).toBeHidden();
  await page.keyboard.press('m');
  await expect(page.locator('#drawer')).toBeVisible();
  await expect(page.getByRole('button', { name: '과수원' })).toBeHidden();
  await page.keyboard.press('Escape');
  await page.locator('#mapButton').click();
  const chart = page.locator('#fullMap');
  await expect(chart).toBeVisible();
  const beforeHover = (await chart.boundingBox())!;
  await chart.hover();
  expect((await chart.boundingBox())!.width).toBe(beforeHover.width);
  await pickPlace(page, 'trail');
  await expect(page.locator('#drawer')).toBeHidden();
  await page.waitForFunction(() => window.deckoTest.get().p.x < 24);
  const delta = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#field canvas')!;
    const c = canvas.getContext('2d')!;
    const { cam, scale } = window.deckoTest.get();
    const d = canvas.width / canvas.clientWidth;
    const pixels = [-4, 4].map(
      (x) => c.getImageData(Math.round((x - cam!.x) * scale * d), Math.round((560 - cam!.y) * scale * d), 1, 1).data,
    );
    return Math.max(...pixels[0]!.map((v, i) => Math.abs(v - pixels[1]![i]!)));
  });
  expect(delta).toBeLessThan(9);
  await page.screenshot({ path: testInfo.outputPath('orchard-walk.png') });
  await page.waitForFunction(() => window.deckoTest.get().p.x < -535 && window.deckoTest.get().route === 0);
});

test('trees, seats and picnic mats are editable world objects', async ({ page }, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  const item = (x: number, y: number) =>
    expect.poll(() => page.evaluate((p) => window.deckoTest.objectAt(p), { x, y }));
  const bench = { x: 528, y: 486 };
  const mat = { x: 572, y: 486 };
  await page.keyboard.press('5');
  await tapWorld(page, bench.x, bench.y);
  await item(bench.x, bench.y).toBe('bench');
  expect(await page.evaluate((p) => window.deckoTest.clear(p.x, p.y), bench)).toBe(false);
  await page.keyboard.press('6');
  await tapWorld(page, mat.x, mat.y);
  await item(mat.x, mat.y).toBe('mat');
  expect(await page.evaluate((p) => window.deckoTest.clear(p.x, p.y), mat)).toBe(true);
  await page.keyboard.press('4');
  await tapWorld(page, 616, 522);
  await item(616, 522).toBe('apple');
  await page.screenshot({ path: testInfo.outputPath('player-placed-objects.png') });
  await page.keyboard.press('2');
  await tapWorld(page, 616, 522);
  await item(616, 522).toBeNull();
  await page.keyboard.press('5');
  await tapWorld(page, bench.x, bench.y);
  await item(bench.x, bench.y).toBeNull();
});

test('the west beach is walkable, editable and has surf that respects reduced motion', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page, '/?test');
  await clearDay(page);
  await page.keyboard.press('n');
  await pickPlace(page, 'west');
  expect((await page.evaluate(() => window.deckoTest.get().p)).x).toBeGreaterThan(-1000);
  await page.waitForFunction(
    () => {
      const { p, route } = window.deckoTest.get();
      return p.x < -1535 && route === 0;
    },
    null,
    { timeout: 19_000 },
  );

  // Read the actual world canvas, excluding the weather/HUD, over a run of rendered frames.
  const surfFrames = () =>
    page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>('#field canvas')!;
      const ctx = canvas.getContext('2d')!;
      const frames = new Set<number>();
      for (let i = 0; i < 20; i++) {
        await new Promise(requestAnimationFrame);
        const { cam, scale } = window.deckoTest.get();
        const d = (scale * canvas.width) / canvas.clientWidth;
        const pixels = ctx.getImageData(
          Math.round((-1845 - cam!.x) * d),
          Math.round((760 - cam!.y) * d),
          Math.round(115 * d),
          Math.round(188 * d),
        ).data;
        let hash = 0;
        for (let j = 0; j < pixels.length; j += 4) hash = (Math.imul(hash, 31) + pixels[j]!) | 0;
        frames.add(hash);
      }
      return frames.size;
    });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(surfFrames).toBe(1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(surfFrames).toBeGreaterThan(1);

  for (const [kind, bag, count, p] of [
    ['flowers', 'bagFlowers', 6, { x: -1584, y: 918 }],
    ['fence', 'bagFences', 12, { x: -1584, y: 954 }],
    ['lantern', 'bagLanterns', 4, { x: -1540, y: 954 }],
  ] as const) {
    await page.keyboard.press('q');
    await expect(page.locator(`#${bag}`)).toHaveText(String(count));
    await page.locator(`[data-tool="${kind}"]`).click();
    await expect(page.locator('#field canvas')).toBeFocused();
    await tapWorld(page, p.x, p.y);
    await expect.poll(() => page.evaluate((p) => window.deckoTest.objectAt(p), p)).toBe(kind);
  }
  await page.screenshot({ path: testInfo.outputPath('west-coast-garden.png') });
  await page.reload();
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  expect(await page.evaluate(() => window.deckoTest.objectAt({ x: -1540, y: 954 }))).toBe('lantern');
  await page.keyboard.press('q');
  await expect(page.locator('#bagLanterns')).toHaveText('3');
});

test('a mailbox placed from the bag stays on its path across reloads @smoke', async ({ page }, info) => {
  await boot(page, '/?test');
  const patch = { x: 528, y: 486 };
  const object = () => page.evaluate((p) => window.deckoTest.objectAt(p), patch);
  const ground = () => page.evaluate((p) => window.deckoTest.groundAt(p), patch);
  expect(await object()).toBeNull();
  expect(await page.evaluate(() => window.deckoTest.places.mail)).toBeUndefined();
  await page.keyboard.press('3');
  await tapWorld(page, patch.x, patch.y);
  await expect.poll(ground).toBe('path');

  const bagSlot = page.locator('.bag-items [data-tool="mailbox"]');
  await page.keyboard.press('q');
  await expect(page.locator('#bagMailboxes')).toHaveText('1');
  await bagSlot.click();
  await tapWorld(page, patch.x, patch.y);
  await expect.poll(object).toBe('mailbox');
  await page.keyboard.press('1');
  await tapWorld(page, patch.x, patch.y - 17);
  await expect(page.getByRole('dialog', { name: '우체통' })).toBeVisible();
  await expect(page.locator('#letterStatus')).toContainText('편지는 공유 마을에서 주고받을 수 있어요.');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: info.outputPath('mailbox-on-path.png'), animations: 'disabled' });

  await boot(page, '/?test');
  expect(await object()).toBe('mailbox');
  expect(await ground()).toBe('path');
  await page.keyboard.press('q');
  await expect(page.locator('#bagMailboxes')).toHaveText('0');
  await bagSlot.click();
  await tapWorld(page, patch.x, patch.y - 17);
  await expect.poll(object).toBeNull();
  expect(await ground()).toBe('path');
  await page.keyboard.press('q');
  await expect(page.locator('#bagMailboxes')).toHaveText('1');
});

test('leave an offline neighbor a private letter at their house @smoke', async ({ browser, baseURL }, info) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const sender = await first.newPage();
    await boot(sender, '/?test&intro');
    await sender.click('#arrival-new');
    await sender.fill('#world-name', '편지 마을');
    const room = await enterShared(sender, '단풍', 'red');
    const receiver = await second.newPage();
    await boot(receiver, `/?test&intro#space=${room}`);
    await receiver.click('#arrival-join');
    await enterShared(receiver, '민트', 'green');
    const box = houseMailbox(await receiver.evaluate(() => window.deckoTest.places.home!));
    await openMenuItem(receiver, '#worldSelect');
    await expect(receiver.locator('#arrival')).toBeVisible();

    expect(await sender.evaluate((p) => window.deckoTest.go(p), { x: box.x, y: box.y + 30 })).toBe(true);
    // Neighbors on the west bank may be more than a thousand walking pixels away.
    await expect(sender.locator('#actionLabel')).toHaveText('편지 남기기', { timeout: 28_000 });
    await tapWorld(sender, box.x, box.y - 16);
    await expect(sender.getByRole('dialog', { name: '민트의 우체통' })).toBeVisible();
    await sender.locator('#letterBody').fill('내일 다리 앞에서 만나!');
    await sender.locator('#letterSend').click();
    await expect(sender.locator('#letterStatus')).toHaveText('편지를 남겼어요.');
    await sender.screenshot({ path: info.outputPath('letter-sent.png'), animations: 'disabled' });
    await sender.keyboard.press('Escape');

    await receiver.getByRole('button', { name: '편지 마을 참가한 마을' }).click();
    await expect(receiver.locator('#arrival')).toBeHidden();
    await tapWorld(receiver, box.x, box.y - 16);
    await expect(receiver.getByRole('dialog', { name: '내 우체통' })).toBeVisible();
    await expect(receiver.locator('#letterList li')).toHaveCount(1);
    await expect(receiver.locator('#letterList')).toContainText('내일 다리 앞에서 만나!');
    await expect(receiver.locator('#letterList')).toContainText('단풍');
    await expect(receiver.locator('#letterList')).toContainText('새 편지');
    await receiver.screenshot({ path: info.outputPath('letter-received.png'), animations: 'disabled' });

    await receiver.locator('#mailCompose').click();
    await receiver.getByRole('button', { name: /단풍.*번 집/ }).click();
    const seeds = receiver.locator('#giftItems button[value="seeds"]');
    await seeds.click();
    await expect(seeds).toHaveAttribute('aria-pressed', 'true');
    await receiver.locator('#letterBody').fill('씨앗을 심어 봐요!');
    await receiver.screenshot({ path: info.outputPath('gift-ready.png') });
    await receiver.locator('#letterSend').click();
    await expect(receiver.locator('#letterStatus')).toHaveText('선물을 보냈어요.');
    await expect.poll(() => receiver.evaluate(() => window.deckoTest.get().pocket.seeds)).toBe(11);
    await expect.poll(() => sender.evaluate(() => window.deckoTest.get().pocket.seeds)).toBe(13);
    await sender.keyboard.press('/');
    await expect(sender.locator('#log')).not.toContainText('내일 다리 앞에서 만나!');
    await expect(sender.locator('#log')).not.toContainText('씨앗을 심어 봐요!');
  } finally {
    await first.close();
    await second.close();
  }
});

test('single-file build runs offline and refuses to join a space @smoke', async ({ page }, testInfo) => {
  const file = pathToFileURL(path.resolve('덱코랜드 - 플레이.html')).href;
  await boot(page, `${file}?test&intro`);
  await expect(page.locator('#worlds-shared-section')).toBeHidden();
  await createSolo(page, '바닷가', '덱코');
  await expect(page.locator('#netState')).toHaveText('혼자 월드');
  expect(await page.evaluate(() => window.deckoTest.get().netStatus)).toBe('solo');
  expect(await page.evaluate(() => window.deckoTest.get().map)).toMatchObject({ version: 6 });
  expect(await page.evaluate(() => window.deckoTest.go(window.deckoTest.places.harbor!))).toBe(true);
  await expect(page.locator('#actionLabel')).toHaveText('다른 마을 가기', { timeout: 35_000 });
  await page.keyboard.press('e');
  await expect(page.locator('#note')).toContainText('이 파일에서는 다른 마을에 갈 수 없어요.');
  await page.screenshot({ path: testInfo.outputPath('offline-file.png') });
});

// Playwright requires the fixtures object to be destructured even when unused.
// biome-ignore lint/correctness/noEmptyPattern: see above
test('plays on Canvas even where WebGL is unavailable', async ({}, testInfo) => {
  const browser = await chromium.launch({
    args: ['--mute-audio', '--disable-webgl', '--disable-webgl2', '--disable-3d-apis'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await boot(page, '/?test');
    expect(await page.evaluate(() => window.deckoTest.renderer())).toBe('canvas');
    await holdKey(page, 'ArrowRight', 300);
    expect(await page.evaluate(() => window.deckoTest.get().p.x)).toBeGreaterThan(468);
    await page.screenshot({ path: testInfo.outputPath('canvas-fallback.png') });
  } finally {
    await browser.close();
  }
});
