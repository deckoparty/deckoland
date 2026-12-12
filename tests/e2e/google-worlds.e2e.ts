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
    await first.getByRole('button', { name: '월드 목록 · 로그인', exact: true }).tap();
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
    await second.getByRole('button', { name: '월드 목록 · 로그인', exact: true }).click();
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

test('returns to the proven guest after Google sign-in before connecting the account', async ({ browser, baseURL }) => {
  const key = process.env.DECKO_TEST_ACCOUNT_KEY;
  test.skip(!key, 'Run the separate local Google fixture browser test.');
  const cookie = await new SignJWT({ sub: crypto.randomUUID().replaceAll('-', '').repeat(2) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('deckoland')
    .setAudience('session')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(key));
  const original = await browser.newContext({ baseURL });
  const fresh = await browser.newContext({ baseURL });
  try {
    const page = await original.newPage();
    // This legacy shared resident exists before Google is available. Only the
    // account discovery response for creation is mocked; the room is real.
    await page.route('**/api/account', (route) =>
      route.fulfill({ json: { available: false, signedIn: false, worlds: [] } }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: '월드 목록 · 로그인', exact: true }).click();
    await page.locator('#arrival-new').click();
    await page.locator('#world-name').fill('이전 마을');
    await page.locator('#arrival-name').fill('이전 주민');
    await page.locator('#world-submit').click();
    await expect(page.locator('#arrival')).toBeHidden();
    const villageId = await page.evaluate(
      () => Object.keys(JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}'))[0],
    );
    expect(villageId).toMatch(/^[a-f0-9]{32}$/);
    await page.unroute('**/api/account');
    await page.reload();
    await page.getByRole('button', { name: '시작하기', exact: true }).click();
    await expect(page.locator('#arrival')).toBeHidden();
    await menu(page, '내 덱코');
    await expect(page.locator('#profileGoogle')).toHaveText('Google로 로그인');
    await page.route('**/auth/google?*', async (route) => {
      const url = new URL(route.request().url());
      expect(url.searchParams.get('room')).toBe(villageId);
      expect(url.searchParams.get('intent')).toBe('link');
      // Complete only the browser-side leg with a signed synthetic session.
      // No production credential or real Google provider is used.
      await original.addCookies([{ url: baseURL!, name: 'deckoland-session', value: cookie, httpOnly: true }]);
      await route.fulfill({ status: 303, headers: { location: `/?login=link#space=${villageId}` } });
    });
    await page.locator('#profileGoogle').click();
    await expect(page.locator('#profileName')).toHaveValue('이전 주민');
    await expect(page.locator('#profileGoogle')).toHaveText('Google 계정에 연결');
    await expect(page.locator('#profileGoogleStatus')).toContainText('맞다면');
    const before = await page.request.get('/api/account');
    expect((await before.json()).worlds).toEqual([]);
    await page.locator('#profileGoogle').click();
    await expect(page.locator('#profileGoogleStatus')).toHaveText('Google 계정에 연결됐어요.');
    await expect(page.locator('#profileGoogle')).toBeHidden();
    await page.close();

    await fresh.addCookies([{ url: baseURL!, name: 'deckoland-session', value: cookie, httpOnly: true }]);
    const second = await fresh.newPage();
    await second.goto('/?login=success');
    await expect(second.getByRole('heading', { name: '내 월드', exact: true })).toBeVisible();
    await expect(second.locator('#arrival-status')).toBeEmpty();
    await second
      .locator('#worlds-account')
      .getByRole('button', { name: /이전 마을/ })
      .click();
    await expect(second.locator('#arrival')).toBeHidden();
    await menu(second, '내 덱코');
    await expect(second.locator('#profileName')).toHaveValue('이전 주민');
    await expect(second.locator('#profileGoogle')).toBeHidden();
  } finally {
    await original.close();
    await fresh.close();
  }
});

test('a Google session cannot claim a legacy resident without the old passkey', async ({ browser, baseURL }) => {
  const key = process.env.DECKO_TEST_ACCOUNT_KEY;
  test.skip(!key, 'Run the separate local Google fixture browser test.');
  const cookie = await new SignJWT({ sub: crypto.randomUUID().replaceAll('-', '').repeat(2) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('deckoland')
    .setAudience('session')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(key));
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await page.route('**/api/account', (route) =>
      route.fulfill({ json: { available: false, signedIn: false, worlds: [] } }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: '월드 목록 · 로그인', exact: true }).click();
    await page.locator('#arrival-new').click();
    await page.locator('#world-name').fill('복구 마을');
    await page.locator('#arrival-name').fill('복구 주민');
    await page.locator('#world-submit').click();
    await expect(page.locator('#arrival')).toBeHidden();
    await menu(page, '내 덱코');
    await page.getByRole('button', { name: '패스키 등록' }).click();
    await expect(page.getByRole('button', { name: '패스키 바꾸기' })).toBeEnabled();
    const room = await page.evaluate(() => {
      const saved = Object.keys(JSON.parse(localStorage.getItem('deckoland-worlds') ?? '{}'))[0];
      localStorage.clear();
      return saved;
    });
    expect(room).toMatch(/^[a-f0-9]{32}$/);
    await page.unroute('**/api/account');
    await context.addCookies([{ url: baseURL!, name: 'deckoland-session', value: cookie, httpOnly: true }]);
    await page.goto(`/?login=link#space=${room}`);
    await expect(page.getByRole('button', { name: '패스키로 입장' })).toBeVisible();
    expect((await (await page.request.get('/api/account')).json()).worlds).toEqual([]);
    await page.getByRole('button', { name: '패스키로 입장' }).click();
    await expect(page.locator('#profileName')).toHaveValue('복구 주민');
    expect((await (await page.request.get('/api/account')).json()).worlds).toEqual([]);
    await page.locator('#profileGoogle').click();
    await expect(page.locator('#profileGoogleStatus')).toHaveText('Google 계정에 연결됐어요.');
  } finally {
    await context.close();
  }
});
