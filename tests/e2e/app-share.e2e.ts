import { expect, type Page, test } from '@playwright/test';
import type { GroundState } from '../../src/shared/gardening';

const seed = 'e9553817880e93a3b5c1113df5d3a0f5';
const map = { version: 4, seed } as const;
const localKey = `deckoland-solo-${seed}`;
const title = '소나무섬';

async function openSolo(page: Page, ground: GroundState = { cells: {}, objects: {} }): Promise<void> {
  await page.setViewportSize({ width: 400, height: 640 });
  await page.goto('/?test&intro&app');
  await page.waitForFunction(() => document.getElementById('loading')?.hidden);
  await page.evaluate(
    ({ map, title, localKey, ground }) => {
      const id = map.seed;
      localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { id, title, mode: 'solo' } }));
      localStorage.setItem(
        localKey,
        JSON.stringify({
          name: '솔이',
          map,
          ground,
          homeStyle: 'porch',
          coins: 100_077,
          fruit: 3,
          xp: 120,
          pocket: { seeds: 9, saplings: 2, benches: 1, mats: 1, pathKits: 1 },
        }),
      );
      localStorage.setItem('deckoland-identity', JSON.stringify({ name: '솔이', kind: 'red', color: '#d9534f' }));
    },
    { map, title, localKey, ground },
  );
  await page.reload();
  await page.getByRole('button', { name: title, exact: true }).press('Enter');
  await expect(page.locator('#arrival')).toBeHidden();
  await page.locator('#app-village').click();
}

async function convert(page: Page): Promise<void> {
  await page.locator('#menuToggle').dispatchEvent('click');
  await page.locator('#villageShare').click();
  await page.locator('#shareConvert').click();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().netStatus)).toBe('online');
  await expect(page.locator('#arrival')).toBeHidden();
}

async function leave(page: Page): Promise<void> {
  await page.locator('#menuToggle').dispatchEvent('click');
  await page.locator('#worldSelect').click();
  await expect(page.locator('#arrival')).toBeVisible();
}

const readOriginal = (page: Page) => page.evaluate((key) => localStorage.getItem(key), localKey);

test('a decorated solo village becomes shared without altering its original save or house @smoke', async ({ page }) => {
  const ground: GroundState = { cells: {}, objects: {} };
  // Saved paths from this seed, generated with the village's normal gardening rule.
  const paths = `0-16 20 26-31 34-36 38-48 53 55-65 67 71-87 90-98 101 103 105-115 120 122-132 134
    138-154 156-161 164-165 168 170 172-173 175-182 188-189 194-199 201 205-221 223-228 231-237 239 241-249 256 262-266 268-272`;
  for (const range of paths.split(/\s+/)) {
    const [first, last = first] = range.split('-').map(Number);
    for (let cell = first!; cell <= last!; cell++) ground.cells[cell] = -2;
  }
  expect(Object.keys(ground.cells)).toHaveLength(200);
  await openSolo(page, ground);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomes)).toEqual([0, 1, 2, 3, 4]);
  const original = await readOriginal(page);

  await convert(page);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomes)).toEqual([0]);
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomeTextures[0])).toMatch(/^home-porch-/);
  const mine = await page.evaluate(() => window.deckoTest.get());
  expect(mine).toMatchObject({ map, ground, fruit: 3, pocket: { seeds: 9, saplings: 2, benches: 1, mats: 1 } });
  expect(mine.coins).toBeGreaterThanOrEqual(100_077);
  expect(mine.xp).toBeGreaterThanOrEqual(120);

  await page.locator('#menuToggle').dispatchEvent('click');
  await page.locator('#villageShare').click();
  await expect(page.locator('#shareActions')).toBeVisible();
  await expect(page.locator('#shareConvert')).toBeHidden();
  await page.locator('#closeModal').click();
  await leave(page);
  expect(await readOriginal(page)).toBe(original);

  await page.reload();
  await expect(page.locator('#worlds-solo .world-row')).toHaveCount(0);
  await expect(page.locator('#arrival-solo')).toBeHidden();
  await expect(page.locator('#arrival-new')).toBeHidden();
  await page.locator('#open-invite').click();
  await expect(page.locator('#arrival-code')).toBeVisible();
  await page.keyboard.press('Escape');
  await page
    .locator('#worlds-shared')
    .getByRole('button', { name: /소나무섬/ })
    .click();
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().netStatus)).toBe('online');
  await expect.poll(() => page.evaluate(() => window.deckoTest.get().visibleHomeTextures[0])).toMatch(/^home-porch-/);
});

test('the original stays selectable if shared recovery information could not be stored', async ({ page }) => {
  await openSolo(page);
  const original = await readOriginal(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'deckoland-worlds' && value.includes('"convertedFrom"'))
        throw new DOMException('', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await convert(page);
  await expect(page.locator('#note')).toContainText('원래 마을은 그대로 있어요');
  await leave(page);
  expect(await readOriginal(page)).toBe(original);
  await page.locator('#worlds-solo').getByRole('button', { name: title, exact: true }).click();
  await expect(page.locator('#arrival')).toBeHidden();
  expect(await page.evaluate(() => window.deckoTest.get().netStatus)).toBe('solo');
});
