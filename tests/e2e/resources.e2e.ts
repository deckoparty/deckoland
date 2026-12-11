import { expect, type Page, test } from '@playwright/test';

async function tapWorld(page: Page, x: number, y: number) {
  const point = await page.evaluate(
    ({ x, y }) => {
      const { cam, scale } = window.deckoTest.get();
      return { x: (x - cam!.x) * scale, y: (y - cam!.y) * scale };
    },
    { x, y },
  );
  await page.mouse.click(point.x, point.y);
}

test('buy, equip and gather two materials without removing old trees @smoke', async ({ page }, info) => {
  test.setTimeout(115_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const map = { version: 2, seed: '12345678'.repeat(4) } as const;
  const id = '0123456789abcdef0123456789abcdef';
  await page.goto('/?test&intro');
  await page.evaluate(
    ({ id, map }) => {
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '돌멩이 마을' } }));
      localStorage.setItem(
        `deckoland-solo-${id}`,
        JSON.stringify({ name: '덱코', map, time: 'day', weather: 'clear' }),
      );
    },
    { id, map },
  );
  await page.reload();
  await page.getByRole('button', { name: '돌멩이 마을' }).click();

  const move = async (name: string) => {
    await page.locator('#mapButton').click();
    await page.locator(`[data-panel="map"] [data-go="${name}"]`).press('Enter');
    await expect(page.getByRole('dialog', { name: '섬 지도' })).toBeHidden();
    await page.waitForFunction(
      (name) => {
        const { p, route } = window.deckoTest.get();
        const q = window.deckoTest.places[name]!;
        return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 33;
      },
      name,
      // This route walks across the island at gameplay speed, including on slow CI renderers.
      { timeout: 40_000 },
    );
  };
  await move('plaza');
  const shop = await page.evaluate(() => window.deckoTest.places.shop!);
  await tapWorld(page, shop.x, shop.y);
  // Older entry variants stop at the door rather than opening the counter immediately.
  await page.waitForFunction(() => {
    if (!document.querySelector<HTMLElement>('[data-panel="shop"]')!.hidden) return true;
    const { p, route } = window.deckoTest.get();
    const q = window.deckoTest.places.shop!;
    return route === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 40;
  });
  if (!(await page.locator('#shopItems').isVisible())) await page.keyboard.press('e');
  await expect(page.locator('#shopItems')).toBeVisible();
  await page.locator('[data-buy="axe"]').click();
  await page.locator('[data-buy="pickaxe"]').click();
  await expect(page.locator('#shopCoins')).toHaveText('0');
  await page.locator('#closeModal').click();

  const cell = (i: number) => page.locator(`#bagSlots [data-bag-cell="${i}"]`);
  const item = (name: string) => page.locator(`#bagSlots [data-bag-cell]:has([data-item="${name}"])`);
  await page.locator('#islandBagButton').click();
  await item('pickaxe').click();
  await cell(0).click();
  await item('axe').click();
  await cell(1).click();
  await page.locator('#closeModal').click();
  await page.keyboard.press('1');
  const rock = { x: 1232, y: 486 };
  await tapWorld(page, rock.x, rock.y - 6);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().pocket.stone)).toBe(2);
  await tapWorld(page, rock.x, rock.y - 5);
  await expect(page.locator('#note')).toContainText('잠시 뒤');
  await page.screenshot({ path: info.outputPath('mining.png') });

  await move('home');
  await page.keyboard.press('2');
  const tree = { x: 528, y: 234 };
  await tapWorld(page, tree.x, tree.y - 22);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().pocket.wood)).toBe(2);
  expect(await page.evaluate((q) => window.deckoTest.objectAt(q), tree)).toMatch(/apple|orange/);
  await page.locator('#islandBagButton').click();
  await expect(item('wood')).toHaveAccessibleName(/목재, 2개/);
  await expect(item('stone')).toHaveAccessibleName(/돌, 2개/);
  await page.screenshot({ path: info.outputPath('materials-bag.png') });
});
