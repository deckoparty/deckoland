import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { cellAt } from '../../src/shared/grid';

test('served v4 island recipes draw unlike coastlines and retain the selected family on reload', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?test&intro');
  await page.waitForFunction(() => window.deckoTest && document.getElementById('loading')!.hidden);
  const examples = [
    { id: 'a9553817880e93a3b5c1113df5d3a0f5', title: '만 테스트', family: 'inlet' },
    { id: 'b9553817880e93a3b5c1113df5d3a0f5', title: '폭포 테스트', family: 'waterfall' },
    { id: 'e9553817880e93a3b5c1113df5d3a0f5', title: '습지 테스트', family: 'wetlands' },
    { id: 'f9553817880e93a3b5c1113df5d3a0f5', title: '반도 테스트', family: 'peninsula' },
  ] as const;
  await page.evaluate((specs) => {
    localStorage.setItem(
      'deckoland-worlds',
      JSON.stringify(Object.fromEntries(specs.map(({ id, title }) => [id, { id, title, mode: 'solo' }]))),
    );
    for (const { id, family } of specs) {
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({
          name: '테스트 덱코',
          weather: 'clear',
          time: 'day',
          map: { version: 4, seed: id, family },
        }),
      );
    }
  }, examples);

  const hashes: string[] = [];
  for (const { id, title, family } of examples) {
    await page.reload();
    await page.getByRole('button', { name: title, exact: true }).press('Enter');
    await expect(page.locator('#arrival')).toBeHidden();
    const map = { version: 4, seed: id, family };
    await expect.poll(() => page.evaluate(() => window.deckoTest.get().map)).toEqual(map);
    await page.locator('#mapButton').press('Enter');
    await expect(page.locator('#fullMap')).toBeVisible();
    const png = await page.locator('#fullMap').screenshot({ path: info.outputPath(`${family}-v4.png`) });
    hashes.push(createHash('sha256').update(png).digest('hex'));
    if (family === 'peninsula') {
      await page.locator('#fullMap').press('End');
      await expect(page.locator('#fullMap')).toHaveAttribute('aria-label', /^남쪽 해안/);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeHidden();
      await page.waitForFunction(
        () => {
          const { p, route } = window.deckoTest.get();
          const south = window.deckoTest.places.south!;
          return !route && Math.hypot(p.x - south.x, p.y - south.y) < 10;
        },
        null,
        { timeout: 20_000 },
      );
      await page.reload();
      await page.getByRole('button', { name: title, exact: true }).press('Enter');
      await expect.poll(() => page.evaluate(() => window.deckoTest.get().map)).toEqual(map);
    }
  }
  expect(new Set(hashes).size).toBe(examples.length);
});

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'touch cliff traversal' : 'keyboard cliff traversal', () => {
    test.use({ hasTouch, reducedMotion: 'reduce' });

    test('walking hops up once; dropping back down still requires a button', async ({ page }, info) => {
      const id = 'e9553817880e93a3b5c1113df5d3a0f5';
      const map = { version: 4, seed: id, family: 'inlet' } as const;
      // A dry ground-to-shelf boundary north of the inlet village, away from natural ramps.
      const low = 235,
        high = 168,
        from = { x: 264, y: 126 };
      await page.clock.setFixedTime(new Date('2026-06-01T03:00:00Z'));
      await page.goto('/?test&intro');
      await page.evaluate(
        ({ id, map }) => {
          const title = '단층 테스트';
          localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title, mode: 'solo' } }));
          localStorage.setItem(
            `deckoland-solo-${id}`,
            JSON.stringify({ map, name: '덱코', hunger: 80, growthAt: Date.now(), time: 'day' }),
          );
        },
        { id, map },
      );
      await page.reload();
      await page.getByRole('button', { name: '단층 테스트', exact: true }).click();
      await expect(page.locator('#arrival')).toBeHidden();
      const state = () =>
        page.evaluate(() => {
          const { p, route, hunger } = window.deckoTest.get();
          return { p, route, hunger };
        });
      const before = await state();
      const fullness = page.getByRole('meter', { name: '포만감' });
      await expect(fullness).toHaveAttribute('aria-valuenow', '80');
      await page.keyboard.press('Space');
      expect(await state()).toEqual(before);
      expect(await page.evaluate((p) => window.deckoTest.go(p), from)).toBe(true);
      await expect
        .poll(
          async () => {
            const { p, route } = await state();
            return !route && Math.hypot(p.x - from.x, p.y - from.y) < 4;
          },
          { timeout: 25_000 },
        )
        .toBe(true);
      const jump = page.getByRole('button', { name: '뛰어넘기' });
      expect(cellAt((await state()).p)).toBe(low);
      expect((await state()).hunger).toBe(before.hunger);
      const touch = hasTouch && (await page.context().newCDPSession(page));
      if (touch) {
        const pad = (await page.locator('#joystick').boundingBox())!;
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: pad.x + pad.width / 2, y: pad.y + pad.height * 0.15 }],
        });
      } else await page.keyboard.down('ArrowUp');
      try {
        await page.waitForFunction(() => window.deckoTest.get().p.y < 108);
      } finally {
        if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else await page.keyboard.up('ArrowUp');
      }
      expect(cellAt((await state()).p)).toBe(high);
      expect((await state()).hunger).toBe(before.hunger - 4);
      await expect(jump).toBeHidden();
      await page.keyboard.down('ArrowDown');
      try {
        await expect(jump).toBeVisible();
        await page.waitForFunction(() => window.deckoTest.avatar()?.contact);
      } finally {
        await page.keyboard.up('ArrowDown');
      }
      const lip = await state();
      expect(lip.p.y).toBeLessThan(100);
      expect(lip.hunger).toBe(before.hunger - 4);
      await page.screenshot({ path: info.outputPath('terrace-edge.png') });
      if (hasTouch) await jump.tap();
      else await page.keyboard.press('Space');
      await expect.poll(async () => cellAt((await state()).p)).toBe(low);
      expect((await state()).hunger).toBe(before.hunger - 8);
      await expect(fullness).toHaveAttribute('aria-valuenow', '72');
      await expect(page.locator('#hungerValue')).toHaveText('72');
      await expect(jump).toBeHidden();
    });
  });
}
