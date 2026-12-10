import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect, type Page, test } from '@playwright/test';
import { IDLE_SLEEP_MS, IDLE_WALK_HOME_MS } from '../../src/shared/content';

const MEADOW = { w: 192, h: 192 };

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

async function join(page: Page, room: string, name: string, kind = 'red'): Promise<string> {
  await openMenuItem(page, '#net');
  await page.fill('#room', room);
  await page.fill('#nickname', name);
  await page.locator(`[name="join-kind"][value="${kind}"]`).check();
  await page.click(room ? '#joinForm button.hudbtn.green' : '#createSpace');
  await page.waitForFunction(() => window.deckoTest.get().netStatus === 'online', null, { timeout: 12_000 });
  return page.locator('#room').inputValue();
}

test('solo loop: walk, focus and restyle with real input', async ({ page }, testInfo) => {
  await boot(page, '/?test');
  // Record the renderer used for the visual evidence.
  testInfo.annotations.push({ type: 'renderer', description: await page.evaluate(() => window.deckoTest.renderer()) });
  const start = await page.evaluate(() => window.deckoTest.get().p);
  await holdKey(page, 'ArrowRight', 500);
  expect((await page.evaluate(() => window.deckoTest.get().p)).x).toBeGreaterThan(start.x + 20);

  // Restyle through the drawer.
  await openMenuItem(page, '#wardrobe');
  await page.selectOption('#kind', 'blue');
  await page.selectOption('#accessory', 'leaf');
  await page.click('#saveStyle');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().kind)).toBe('blue');
  await expect(page.locator('#drawer')).toBeHidden();

  // Focus at home pays coins and ends from the HUD button.
  expect(
    await page.evaluate(() => window.deckoTest.go(window.deckoTest.places.home!, () => window.deckoTest.act('home'))),
  ).toBe(true);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().start > 0)).toBe(true);
  await expect(page.locator('#stage')).toHaveClass(/in-focus/);
  await expect(page.locator('#timer')).toHaveText(/^[01]:\d\d$/);
  await expect
    .poll(() => page.evaluate(() => window.deckoTest.get().coins), { timeout: 12_000 })
    .toBeGreaterThanOrEqual(10);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: testInfo.outputPath('solo-focus.png') });
  await page.click('#focus');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().start)).toBe(0);
  await expect(page.locator('#stage')).not.toHaveClass(/in-focus/);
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
    await boot(a, '/?test');
    await boot(b, '/?test');
    const room = await join(a, '', '풀잎');
    await join(b, room, '민트');
    await tapWorld(a, 685, 473);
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
    await expect(a.locator('#focusStatus')).toHaveText('일하는 중');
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
  const first = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const second = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const a = await first.newPage();
  const b = await second.newPage();
  await boot(a, '/?test');
  await boot(b, '/?test');
  const room = await join(a, '', '덱코');
  await join(b, room, '민트', 'blue');
  expect(await b.evaluate(() => window.deckoTest.get().kind)).toBe('blue');
  expect(await a.evaluate(() => window.deckoTest.get().slot)).toBe(0);
  expect(await b.evaluate(() => window.deckoTest.get().slot)).toBe(1);
  await expect.poll(() => a.evaluate(() => window.deckoTest.get().peers.map((p) => p.name))).toEqual(['민트']);
  await expect(a.locator('#spaceCount')).toHaveText('2명');

  // Player two crosses the bridge to player one's door and waves.
  expect(await b.evaluate(() => window.deckoTest.go({ x: 470, y: 440 }))).toBe(true);
  await expect(b.locator('#wave')).toBeVisible({ timeout: 30_000 });
  await b.waitForFunction(() => window.deckoTest.get().route === 0);
  await b.click('#wave');
  await expect(a.locator('#spaceEvent')).toContainText('민트님이 인사했어.');
  await a.screenshot({ path: testInfo.outputPath('shared-meet.png') });

  // A new room is empty until the first message. Chat from the second player shows as a badge on the first.
  await b.keyboard.press('/');
  await expect(b.locator('#chatInput')).toBeFocused();
  await expect(b.getByRole('log', { name: '채팅 기록' })).toHaveText('아직 나눈 대화가 없어.');
  await b.keyboard.insertText('같은 마을에서 안녕');
  await b.keyboard.press('Enter');
  await expect(b.locator('#log')).toContainText('같은 마을에서 안녕');
  await expect(b.locator('#log')).not.toContainText('아직 나눈 대화가 없어.');
  const unreadChat = a.getByRole('button', { name: '채팅, 읽지 않은 메시지 1개' });
  await expect(unreadChat.locator('#unread')).toBeVisible();
  await expect(a.locator('#menuToggle #unread')).toHaveCount(0);
  await unreadChat.click();
  await expect(a.locator('#chatInput')).toBeFocused();
  await expect(a.locator('#log')).toContainText('같은 마을에서 안녕');
  await expect(a.locator('#unread')).toBeHidden();
  await a.keyboard.press('Escape');

  await b.keyboard.press('Escape');
  await expect(b.locator('#chat')).toBeHidden();
  await expect(b.locator('#field canvas')).toBeFocused();
  await b.keyboard.press('3');
  await expect(b.locator('#equipped')).toHaveText('흙길');
  await tapWorld(b, 572, 486);
  await expect.poll(() => a.evaluate(() => window.deckoTest.groundAt({ x: 572, y: 486 }))).toBe('path');

  // Leaving returns to the solo village and does not copy the room's path into the solo save.
  await openMenuItem(a, '#net');
  await a.click('#leaveSpace');
  expect(await a.evaluate(() => window.deckoTest.get().netStatus)).toBe('solo');
  await expect(a.locator('#netState')).toHaveText('혼자 플레이');
  expect(await a.evaluate(() => window.deckoTest.groundAt({ x: 572, y: 486 }))).toBe('grass');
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
  await page.selectOption('#set-weather', 'clear');
  await page.selectOption('#set-time', 'day');
  await page.click('#closeModal');
  await expect(page.locator('#weatherLabel')).toContainText('맑음');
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
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(
      () => {
        const actor = window.deckoTest.avatar();
        return actor?.view === 'right' && actor.frame.endsWith('-1');
      },
      null,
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
    await tapWorld(page, 558, 478);
    await page.waitForFunction(() => window.deckoTest.get().p.x > 549 && window.deckoTest.get().route === 0, null, {
      timeout: 10_000,
    });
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
  await boot(page, '/?test');
  await clearDay(page);
  await expect(page.getByRole('navigation', { name: '도구 슬롯' })).toBeVisible();
  await page.getByRole('button', { name: '전체 지도 열기' }).click();
  await expect(page.getByRole('heading', { name: '섬 지도' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('island-map.png') });
  await page.getByRole('button', { name: '북쪽 숲' }).click();
  expect((await page.evaluate(() => window.deckoTest.get().p)).y).toBeGreaterThan(0); // No teleport.
  await page.waitForFunction(() => window.deckoTest.get().p.y < -260 && window.deckoTest.get().route === 0);
  await page.keyboard.press('n');
  await page.getByRole('button', { name: '남쪽 해안' }).click();
  await page.waitForFunction(() => window.deckoTest.get().p.y > 1170 && window.deckoTest.get().route === 0, null, {
    timeout: 23_000,
  });
  await page.getByRole('button', { name: '낚싯대' }).click();
  // Casting at water out of reach walks to the shore first. The bobber is interactive in the bite window.
  await tapWorld(page, 510, 1350);
  await expect(page.locator('#actionLabel')).toHaveText('입질! 낚아채기', { timeout: 9000 });
  await page.screenshot({ path: testInfo.outputPath('shore-bite.png') });
  await page.keyboard.press('e');
  await page.keyboard.press('q');
  await expect(page.locator('#bagFish')).toHaveText('1');
  await page.screenshot({ path: testInfo.outputPath('bag.png') });
  await page.reload();
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  await page.click('#bagButton');
  await expect(page.locator('#bagFish')).toHaveText('1');
});

test('shape changes preserve the dye, and dragging a Decko squishes its body without resizing its eyes', async ({
  page,
}, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  await openMenuItem(page, '#wardrobe');
  await page.locator('#avatarColor').fill('#a64caf');
  await page.selectOption('#kind', 'green');
  await expect(page.locator('#avatarColor')).toHaveValue('#a64caf');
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
    await host.locator('#arrival-name').fill('새싹');
    await host.locator('[name="arrival-kind"][value="yellow"]').check();
    await host.getByRole('button', { name: '다음' }).click();
    await host.getByRole('button', { name: '새 마을 만들기' }).first().click();
    await expect.poll(() => host.evaluate(() => window.deckoTest.get().netStatus)).toBe('online');
    await expect(host.locator('#arrival')).toBeHidden();
    expect(await host.evaluate(() => window.deckoTest.get().kind)).toBe('yellow');
    await openMenuItem(host, '#net');
    await host.click('#copyInvite');
    await expect(host.locator('#joinStatus')).toHaveText('초대 링크를 복사했어.');
    const link = new URL(await host.evaluate(() => navigator.clipboard.readText()));
    expect(link.hash).toMatch(/^#space=[0-9a-f]{32}$/);
    link.search = '?test&intro';
    await host.click('#closeModal');

    const visitor = await guest.newPage();
    await boot(visitor, link.href);
    await visitor.locator('#arrival-name').fill('풀잎');
    await visitor.locator('[name="arrival-kind"][value="green"]').check();
    await visitor.screenshot({ path: testInfo.outputPath('arrival-narrow.png') });
    await visitor.getByRole('button', { name: '다음' }).click();
    await expect(visitor.locator('#arrival-code')).toHaveValue(link.hash.slice(7));
    await visitor.click('#arrival-join');
    await expect.poll(() => host.evaluate(() => window.deckoTest.get().peers[0]?.name)).toBe('풀잎');
    await expect(visitor.locator('#arrival')).toBeHidden();
    expect(await visitor.evaluate(() => window.deckoTest.get().kind)).toBe('green');
    expect(await visitor.evaluate(() => document.activeElement?.parentElement?.id)).toBe('field');
    const sharedPond = await host.evaluate(() => window.deckoTest.places.pond);
    expect(await visitor.evaluate(() => window.deckoTest.places.pond)).toEqual(sharedPond);
    const before = await host.evaluate(() => window.deckoTest.get().p.x);
    await holdKey(host, 'd', 330);
    expect(await host.evaluate(() => window.deckoTest.get().p.x)).toBeGreaterThan(before + 10);
    await openMenuItem(host, '#net');
    await host.click('#leaveSpace');
    await expect.poll(() => host.evaluate(() => window.deckoTest.get().netStatus)).toBe('solo');
    const soloPond = await host.evaluate(() => window.deckoTest.places.pond);
    expect(soloPond).not.toEqual(sharedPond);
    await join(host, link.hash.slice(7), '새싹', 'yellow');
    expect(await host.evaluate(() => window.deckoTest.places.pond)).toEqual(sharedPond);
  } finally {
    await first.close();
    await guest.close();
  }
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
  await expect(message).toHaveValue('');
  await toggle.click();
  await expect(canvas).toBeFocused();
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

test('a new solo island keeps its rendered map and edits after reload', async ({ page }, testInfo) => {
  await boot(page, '/?test&intro');
  const originalPond = await page.evaluate(() => window.deckoTest.places.pond);
  await page.locator('#arrival-name').fill('새봄');
  await page.getByRole('button', { name: '다음' }).click();
  await page.click('#arrival-solo');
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
    // Sample the far half of the pond, away from the map label drawn above the bank.
    const pixel = canvas.getContext('2d')!.getImageData(Math.round(x), Math.round(y - 105 * scale), 1, 1).data;
    return {
      x: (x * canvas.clientWidth) / canvas.width,
      y: (y * canvas.clientHeight) / canvas.height,
      pixel: [...pixel],
    };
  }, pond);
  expect(bankPixel.pixel).toEqual([129, 169, 175, 255]);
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
  const name = page.locator('#arrival-name');
  await expect(name).toBeFocused();
  await name.fill('   ');
  await page.keyboard.press('Enter');
  expect(await name.evaluate((e: HTMLInputElement) => e.validationMessage)).toBe('이름을 입력해 줘.');
  await name.fill('풀잎');
  await page.keyboard.press('Enter');
  const code = page.locator('#arrival-code');
  await code.fill('잘못된 링크');
  await page.keyboard.press('Enter');
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#arrival-status')).toHaveText('초대 링크나 마을 코드를 확인해 줘.');
  await code.fill('다른 링크');
  await expect(code).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#arrival-status')).toBeEmpty();
  await page.click('#arrival-back');
  await expect(name).toHaveValue('풀잎');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.click('#mapButton');
  await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeVisible();
  await page.keyboard.press('Escape');

  await openMenuItem(page, '[data-panel="menu"] [data-go="plaza"]');
  await expect(page.locator('#actionLabel')).toHaveText('채팅 열기', { timeout: 15_000 });
  await page.keyboard.press('e');
  const close = page.locator('#chatClose');
  const log = page.getByRole('log', { name: '채팅 기록' });
  await expect(close).toBeFocused();
  await expect(log).toContainText('잠깐 쉴래?');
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
  await expect(canvas).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('e');
  await close.click();
  await expect(canvas).toBeFocused();
});

test('the orchard shares the same surface and the shortcut walks there from the menu', async ({ page }, testInfo) => {
  await boot(page, '/?test');
  await clearDay(page);
  await expect(page.getByRole('button', { name: '과수원' })).toBeHidden();
  await page.keyboard.press('m');
  await expect(page.locator('#drawer')).toBeVisible();
  await page.getByRole('button', { name: '과수원' }).click();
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
  await expect(page.locator('#where')).toHaveText('과수원');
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

test('single-file build runs offline and refuses to join a space @smoke', async ({ page }, testInfo) => {
  const file = pathToFileURL(path.resolve('덱코랜드 - 플레이.html')).href;
  await boot(page, `${file}?test`);
  expect(await page.evaluate(() => document.getElementById('netState')!.textContent)).toBe('혼자 플레이');
  await openMenuItem(page, '#net');
  await page.fill('#room', 'garden');
  await page.fill('#nickname', '덱코');
  await page.click('#joinForm button.hudbtn.green');
  await expect(page.locator('#note')).toHaveText('이 파일은 혼자 플레이할 수 있어. 함께 하려면 동봉된 서버를 실행해.');
  expect(await page.evaluate(() => window.deckoTest.get().netStatus)).toBe('solo');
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
