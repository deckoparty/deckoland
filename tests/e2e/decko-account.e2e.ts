import { expect, type Page, test } from '@playwright/test';
import { virtualPasskey } from './passkey';

async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: '메뉴', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

async function rename(page: Page, name: string) {
  await page.locator('#profileName').fill(name);
  await page.getByRole('button', { name: '이름 저장' }).click();
}

test('Decko passkey resumes a private island and the same shared resident without transferring browser saves @smoke', async ({
  browser,
  page,
  baseURL,
}, info) => {
  const first = await virtualPasskey(page);
  const phone = await browser.newContext({ baseURL, viewport: { width: 390, height: 650 }, hasTouch: true });
  try {
    await page.goto('/?test&intro');
    await page.evaluate(() => {
      localStorage.setItem(
        'decko-village-riverside-v2',
        JSON.stringify({
          name: '산들',
          coins: 271,
          harvest: 7,
          messages: [{ who: '나', text: '이 기기에만' }],
          map: { version: 5, seed: 'a'.repeat(32), family: 'inlet' },
        }),
      );
    });
    await page.reload();
    const options = page.waitForResponse((r) => r.url().endsWith('/auth/decko/register'));
    await page.locator('#decko-register').click();
    await expect(page.locator('#account-sign-out')).toBeVisible({ timeout: 10000 });
    expect(await (await options).json()).toMatchObject({
      rp: { id: 'localhost' },
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await expect(page.locator('#worlds-account .world-row')).toHaveCount(0);
    await page.locator('#worlds-solo .world-row').click();
    await menu(page, '내 덱코');
    const copied = page.waitForRequest((r) => r.url().endsWith('/api/account/solo') && r.postDataJSON().op === 'save');
    await page.getByRole('button', { name: '계정에 복사', exact: true }).click();
    const { data } = (await copied).postDataJSON();
    expect(data).toMatchObject({ coins: 271, harvest: 7, map: { version: 5, seed: 'a'.repeat(32) } });
    expect(data).not.toHaveProperty('messages');
    await expect(page.locator('#profileGoogleStatus')).toHaveText('계정에 저장했어요.');
    await rename(page, '산들바람');
    await page.keyboard.press('Escape');
    await menu(page, '월드 나가기');
    await expect(page.locator('#worlds-account .world-row')).toHaveCount(1);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('decko-village-riverside-v2')!).name)).toBe(
      '산들',
    );
    await page.locator('#arrival-new').click();
    await page.locator('#world-name').fill('구름 마을');
    await page.locator('#arrival-name').fill('하늘');
    await page.locator('#world-submit').click();
    await expect(page.locator('#arrival')).toBeHidden();
    await menu(page, '월드 나가기');
    await expect(page.locator('#worlds-account .world-row')).toHaveCount(2);

    const second = await phone.newPage();
    const restored = await virtualPasskey(second);
    const { credentials } = await first.cdp.send('WebAuthn.getCredentials', { authenticatorId: first.authenticatorId });
    await restored.cdp.send('WebAuthn.addCredential', {
      authenticatorId: restored.authenticatorId,
      credential: credentials[0]!,
    });
    await second.goto('/?test&intro');
    await second.locator('#decko-login').tap();
    await expect(second.locator('#worlds-account .world-row')).toHaveCount(2, { timeout: 10000 });
    await second.screenshot({ path: info.outputPath('decko-account-phone.png'), animations: 'disabled' });
    await second.locator('#worlds-account').getByText('구름 마을').tap();
    await expect(second.locator('#arrival')).toBeHidden();
    await menu(second, '내 덱코');
    await expect(second.locator('#profileName')).toHaveValue('하늘');
    await second.keyboard.press('Escape');
    await menu(second, '월드 나가기');

    for (const client of [page, second]) {
      await client.locator('#worlds-account').getByText('내 첫 마을').click();
      await expect(client.locator('#arrival')).toBeHidden();
      await menu(client, '내 덱코');
      await expect(client.locator('#profileName')).toHaveValue('산들바람');
    }
    const saved = second.waitForResponse(
      (r) => r.url().endsWith('/api/account/solo') && r.request().postDataJSON().op === 'save',
    );
    await rename(second, '새 이름');
    expect((await saved).ok()).toBe(true);
    await rename(page, '다른 이름');
    await expect(page.locator('#saveDetails')).toContainText('덮어쓰지 않았어요');
    await page.locator('#keepCopy').click();
    await expect(page.locator('#saveProblem')).toBeHidden();
    await page.keyboard.press('Escape');
    await menu(page, '월드 나가기');
    await expect(page.locator('#worlds-solo .world-row')).toHaveCount(2);
    await page.locator('#worlds-account').getByText('내 첫 마을').click();
    await menu(page, '내 덱코');
    await expect(page.locator('#profileName')).toHaveValue('새 이름');

    await second.keyboard.press('Escape');
    await menu(second, '월드 나가기');
    const session = (await phone.cookies()).find((c) => c.name === 'deckoland-session')!;
    expect(session.httpOnly).toBe(true);
    await second.locator('#account-sign-out').click();
    await expect(second.locator('#decko-login')).toBeVisible();
    // Even the previous fixture cookie no longer grants access after logout.
    await phone.addCookies([session]);
    expect((await (await second.request.get('/api/account')).json()).signedIn).toBe(false);
    await second.reload();
    await expect(second.locator('#decko-login')).toBeVisible();
    await expect(second.locator('.world-row')).toHaveCount(0);
    expect(await second.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
  } finally {
    await phone.close();
  }
});

test('a new account island retries a failed save and never falls back to a guest save after logout', async ({
  page,
}) => {
  await virtualPasskey(page);
  await page.goto('/');
  await page.getByRole('button', { name: '월드 목록 · 로그인' }).click();
  await page.locator('#decko-register').click();
  await page.locator('#account-solo').click();
  await page.locator('#arrival-name').fill('찻잎');
  await page.locator('#world-name').fill('동백섬');
  await page.route('**/api/account/solo', (route) => route.abort(), { times: 1 });
  await page.locator('#world-submit').click();
  await expect(page.locator('#saveWarning')).toContainText('저장하지 못했어요');
  await page.getByRole('button', { name: '메뉴', exact: true }).click();
  await page.locator('#retrySave').click();
  await expect(page.locator('#saveProblem')).toBeHidden();
  await page.locator('#currentWorld').click();
  const title = page.getByRole('textbox', { name: '마을 이름', exact: true });
  await title.fill('다시 찾은 동백섬');
  await title.press('Enter');
  await page.locator('#worldSelect').click();
  await expect(page.locator('#worlds-account')).toContainText('다시 찾은 동백섬');
  await page.reload();
  await page.locator('#title-start').click();
  await menu(page, '내 덱코');
  await expect(page.locator('#profileName')).toHaveValue('찻잎');
  const elsewhere = await page.context().newPage();
  await elsewhere.goto('/?intro');
  await elsewhere.locator('#account-sign-out').click();
  await expect(elsewhere.locator('#decko-login')).toBeVisible();
  await rename(page, '미저장');
  await expect(page.locator('#saveDetails')).toContainText('세션이 끝났어요');
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
});

test('an existing guest links only by explicit confirmation after Decko login', async ({ page }) => {
  await virtualPasskey(page);
  await page.goto('/?intro');
  await page.locator('#arrival-new').click();
  await page.locator('#world-name').fill('기존 공유섬');
  await page.locator('#arrival-name').fill('가지');
  await page.locator('#world-submit').click();
  await menu(page, '내 덱코');
  await page.locator('#profileSync').click();
  await page.locator('#decko-register').click();
  await expect(page.locator('#account-sign-out')).toBeVisible();
  await expect(page.locator('#worlds-account .world-row')).toHaveCount(0);
  await page.locator('#worlds-shared .world-row').click();
  await menu(page, '내 덱코');
  await expect(page.locator('#profileName')).toHaveValue('가지');
  expect((await (await page.request.get('/api/account')).json()).worlds).toHaveLength(0);
  await page.getByRole('button', { name: 'Decko 계정에 연결' }).click();
  await expect(page.locator('#profileGoogleStatus')).toContainText('연결됐어요');
  await page.keyboard.press('Escape');
  await menu(page, '월드 나가기');
  await expect(page.locator('#worlds-account')).toContainText('기존 공유섬');
});
