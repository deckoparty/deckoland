import { expect, type Page, test } from '@playwright/test';
import { SignJWT } from 'jose';

async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: '메뉴', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

// Optional browser check using a real local Worker and a fixture session, never
// production credentials. The OAuth redirect and rejection are in bun test.
test('an account lists several worlds in a clean second browser', async ({ browser, baseURL }, info) => {
  const key = process.env.DECKO_TEST_ACCOUNT_KEY;
  test.skip(!key, 'Run the separate local Google fixture browser test.');
  const cookie = await new SignJWT({ sub: crypto.randomUUID().replaceAll('-', '').repeat(2) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('deckoland')
    .setAudience('session')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(key));
  const a = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const b = await browser.newContext({ baseURL });
  try {
    for (const context of [a, b]) {
      await context.addCookies([{ url: baseURL!, name: 'deckoland-session', value: cookie, httpOnly: true }]);
    }
    const first = await a.newPage();
    await first.goto('/');
    await first.getByRole('button', { name: '월드 목록', exact: true }).tap();
    await expect(first.locator('#account-sign-out')).toBeVisible();
    for (const title of ['솔바람 마을', '별빛 마을']) {
      await first.locator('#arrival-new').tap();
      await first.locator('#world-name').fill(title);
      await first.locator('#arrival-name').fill('별이');
      await first.locator('#world-submit').tap();
      await expect(first.locator('#arrival')).toBeHidden();
      await menu(first, '월드 나가기');
      await expect(first.locator('#worlds-account').getByText(title)).toBeVisible();
    }
    await first.screenshot({ path: info.outputPath('account-worlds-phone.png'), animations: 'disabled' });
    const second = await b.newPage();
    await second.goto('/');
    await second.getByRole('button', { name: '월드 목록', exact: true }).click();
    await expect(second.locator('#worlds-account .world-row')).toHaveCount(2);
    await second.reload();
    await second.getByRole('button', { name: '시작하기', exact: true }).click();
    await expect(second.locator('#arrival')).toBeHidden();
    await menu(second, '내 덱코');
    await expect(second.locator('#profileName')).toHaveValue('별이');
    await expect(second.locator('#profileGoogle')).toBeHidden();
  } finally {
    await a.close();
    await b.close();
  }
});
