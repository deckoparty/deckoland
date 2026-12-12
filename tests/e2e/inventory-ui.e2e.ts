import { expect, test } from '@playwright/test';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';

for (const mobile of [false, true]) {
  test.describe(mobile ? 'phone bag' : 'desktop bag', () => {
    test.use({ viewport: mobile ? { width: 393, height: 852 } : { width: 1280, height: 800 }, hasTouch: mobile });
    test('quick row is the bag, with large square targets and a separate bag button', async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/?test&intro');
      await page.waitForFunction(() => document.getElementById('loading')!.hidden);
      await page.evaluate((id) => {
        localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title: '소나무섬', mode: 'solo' } }));
        localStorage.setItem(
          `deckoland-solo-${id}`,
          JSON.stringify({
            name: '솔이',
            map: { version: 3, seed: id },
            pocket: {
              seeds: 12,
              saplings: 0,
              benches: 0,
              mats: 0,
              hoes: 1,
              rods: 1,
              wood: 6,
              stone: 4,
              flowers: 2,
              mailboxes: 1,
            },
            harvest: 5,
            fruit: 2,
            weather: 'clear',
            time: 'day',
          }),
        );
        localStorage.setItem(`slots:${id}:0`, JSON.stringify({ items: ['rod', null, 'hoe', null, null] }));
      }, seed);
      await page.clock.setFixedTime(new Date('2026-10-01T03:00:00Z'));
      await page.reload();
      await page.getByRole('button', { name: '소나무섬', exact: true }).press('Enter');
      await expect(page.locator('#arrival')).toBeHidden();
      const slot = page.locator('#quickSlots [data-quick-slot="1"]');
      if (mobile) {
        const toggle = page.locator('#trayToggle');
        const before = await toggle.boundingBox();
        await expect(page.locator('#toolTray')).toBeHidden();
        await toggle.tap();
        await expect(slot).toBeHidden();
        await expect(page.locator('#quickSlots button:visible')).toHaveCount(2);
        const rod = page.locator('#quickSlots [data-quick-slot="0"]');
        await rod.tap();
        await expect(rod).toHaveAttribute('aria-pressed', 'true');
        await expect(rod).toHaveCSS('background-color', 'rgb(224, 235, 210)');
        await expect(page.locator('#islandBagButton')).toBeHidden();
        expect(await toggle.boundingBox()).toEqual(before);
        await toggle.tap();
        await rod.tap();
        await expect(rod).toHaveAttribute('aria-pressed', 'false');
      } else {
        await slot.press('Enter');
        await expect(slot).toHaveAttribute('aria-pressed', 'true');
      }
      await expect(page.locator('#drawer')).toBeHidden();
      await expect(page.locator('#quickSlots button')).toHaveCount(5);
      await expect(page.locator('#toolBar #islandBagButton')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('hotbar.png') });

      const bag = page.locator('#islandBagButton');
      if (mobile) await page.locator('#trayToggle').tap();
      await (mobile ? bag.tap() : bag.press('Enter'));
      const slots = page.locator('#bagSlots');
      await expect(slots.locator('button')).toHaveCount(20);
      await expect(slots.locator('[data-quick-row]')).toHaveCount(5);
      await expect(slots).not.toContainText('빠른 슬롯');
      await expect(slots).toHaveAccessibleName(/첫 줄은 빠른 슬롯/);
      await expect(page.locator('[data-panel="bag"] details')).toHaveCount(0);
      const journal = page.getByRole('button', { name: '낚시 수첩' });
      await (mobile ? journal.tap() : journal.press('Enter'));
      await expect(slots).toBeHidden();
      await expect(page.locator('#emptyPond')).toBeVisible();
      await expect(page.locator('#fishingJournalCount')).toHaveText('0 / 17종');
      const back = page.getByRole('button', { name: '보관함으로 돌아가기' });
      await (mobile ? back.tap() : back.press('Enter'));
      await expect(journal).toBeFocused();
      await expect(slots).toBeVisible();
      await expect(slots.locator('[data-bag-cell="0"]')).toHaveAccessibleName('가방 1: 낚싯대');
      expect(
        await slots.locator('button').evaluateAll((items) =>
          items.every((item) => {
            const { width, height } = item.getBoundingClientRect();
            return width >= 44 && Math.abs(width - height) < 1;
          }),
        ),
      ).toBe(true);
      await page.screenshot({ path: info.outputPath('bag.png') });
      const from = slots.locator('[data-bag-cell]:has([data-item="seeds"])');
      const to = slots.locator('[data-bag-cell="1"]');
      if (mobile) {
        await from.tap();
        await expect(page.locator('#inventoryHint')).toHaveText('씨앗 · 옮길 칸을 골라요.');
        await to.tap();
        const fruit = slots.locator('[data-bag-cell]:has([data-item="fruit"])');
        const destination = slots.locator('[data-bag-cell="3"]');
        const a = (await fruit.boundingBox())!;
        const b = (await destination.boundingBox())!;
        const session = await page.context().newCDPSession(page);
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: a.x + a.width / 2, y: a.y + a.height / 2 }],
        });
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }],
        });
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await session.detach();
        await expect(destination).toHaveAccessibleName('가방 4: 과일, 2개');
      } else {
        const a = (await from.boundingBox())!;
        const b = (await to.boundingBox())!;
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 7 });
        await page.mouse.up();
      }
      await expect(to).toHaveAccessibleName('가방 2: 씨앗, 12개');
      await expect(slot.locator('.quick-art')).toHaveAttribute('data-item', 'seeds');
      await expect(page.locator('#drawer')).toBeVisible();
      expect(await page.locator('#drawer').evaluate((drawer) => drawer.scrollWidth <= drawer.clientWidth + 1)).toBe(
        true,
      );
    });
  });
}
