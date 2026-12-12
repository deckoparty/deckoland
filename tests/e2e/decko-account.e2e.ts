import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { EMAIL_RESEND_SECONDS } from '../../src/shared/account';
import { deliveredCode } from '../email-outbox';

async function signIn(page: Page, email = `${randomUUID()}@example.org`, seen = new Set<string>()) {
  if (!(await page.locator('#arrival-login').isVisible())) {
    await page.getByRole('button', { name: '로그인', exact: true }).click();
  }
  await page.getByRole('textbox', { name: '이메일', exact: true }).fill(email);
  await page.getByRole('button', { name: '인증번호 받기' }).click();
  const code = page.getByRole('textbox', { name: '인증번호', exact: true });
  await expect(code).toBeFocused();
  await expect(page.locator('#email-resend')).toBeDisabled();
  await code.fill(await deliveredCode(email, seen));
  await code.press('Enter');
  await expect(page.locator('#account-sign-out')).toBeVisible();
  await expect(page.locator('#login-code')).toHaveValue('');
}

async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: '메뉴', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

async function rename(page: Page, name: string) {
  await page.locator('#profileName').fill(name);
  await page.getByRole('button', { name: '이름 저장' }).click();
}

test('Decko Party email sign-in resumes a private island and the same shared resident without transferring browser saves @smoke', async ({
  browser,
  page,
  baseURL,
}, info) => {
  const email = `${randomUUID()}@example.org`;
  const delivered = new Set<string>();
  await page.addInitScript(() => {
    Object.defineProperty(window, 'PublicKeyCredential', { value: undefined });
  });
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
    await signIn(page, email, delivered);
    const readyAt = Date.now() + EMAIL_RESEND_SECONDS * 1000;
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
    await second.goto('/?test&intro');
    // Use the same resend budget as production. A new browser needs a fresh delivery.
    await new Promise((resolve) => setTimeout(resolve, Math.max(readyAt - Date.now(), 0)));
    await signIn(second, email.toUpperCase(), delivered);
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
    await expect(second.locator('#library-login')).toBeFocused();
    await phone.addCookies([session]);
    expect((await (await second.request.get('/api/account')).json()).signedIn).toBe(false);
    await second.reload();
    await expect(second.locator('#library-login')).toBeVisible();
    await expect(second.locator('.world-row')).toHaveCount(0);
    expect(await second.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
  } finally {
    await phone.close();
  }
});

test('a phone can correct an address, retry a failed send, and enter the received code @smoke', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  const email = `${randomUUID()}@example.org`;
  const field = page.getByRole('textbox', { name: '이메일', exact: true });
  await expect(page.getByText(/패스키|비밀번호/).filter({ visible: true })).toHaveCount(0);
  await field.fill(email);
  for (const [quota, hint] of [
    ['daily', '오전 9시'],
    ['monthly', '다음 달'],
  ] as const) {
    await page.route('**/auth/email/request', (route) => route.fulfill({ status: 429, json: { quota } }), { times: 1 });
    await field.press('Enter');
    await expect(page.locator('#email-status')).toContainText(hint);
    await expect(field).toHaveValue(email);
    await expect(page.locator('#login-code')).toBeHidden();
  }
  await page.route('**/auth/email/request', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await field.press('Enter');
  await expect(page.locator('#email-status')).toContainText('보낼 수 없어요');
  await field.press('Enter');
  const code = page.locator('#login-code');
  await expect(code).toBeFocused();
  await expect(page.locator('#email-submit')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('email-phone.png'), animations: 'disabled' });
  const sent = await deliveredCode(email);
  await code.fill(sent === '000000' ? '123456' : '000000');
  await code.press('Enter');
  await expect(page.locator('#email-status')).toContainText('맞지 않거나');
  await page.locator('#email-change').click();
  await expect(field).toBeFocused();
  await expect(code).toHaveValue('');
  await signIn(page);
  await expect(page.locator('#account-solo')).toBeVisible();
});

test('a new account island retries a failed save and never falls back to a guest save after logout', async ({
  page,
}) => {
  await page.goto('/');
  await signIn(page);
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
  await expect(elsewhere.locator('#library-login')).toBeVisible();
  await rename(page, '미저장');
  await expect(page.locator('#saveDetails')).toContainText('세션이 끝났어요');
  expect(await page.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
});

test('an existing guest links only by explicit confirmation after Decko login', async ({ page }) => {
  await page.goto('/?intro');
  await page.locator('#arrival-new').click();
  await page.locator('#world-name').fill('기존 공유섬');
  await page.locator('#arrival-name').fill('가지');
  await page.locator('#world-submit').click();
  await menu(page, '내 덱코');
  await page.locator('#profileSync').click();
  await signIn(page);
  await expect(page.locator('#worlds-account .world-row')).toHaveCount(0);
  await page.locator('#worlds-shared .world-row').click();
  await menu(page, '내 덱코');
  await expect(page.locator('#profileName')).toHaveValue('가지');
  expect((await (await page.request.get('/api/account')).json()).worlds).toHaveLength(0);
  await page.getByRole('button', { name: 'Decko Party 계정에 연결' }).click();
  await expect(page.locator('#profileGoogleStatus')).toContainText('연결됐어요');
  await page.keyboard.press('Escape');
  await menu(page, '월드 나가기');
  await expect(page.locator('#worlds-account')).toContainText('기존 공유섬');
});
