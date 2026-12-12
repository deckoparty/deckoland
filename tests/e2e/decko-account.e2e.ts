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
    await page.locator('#decko-register').click();
    await expect(page.locator('#account-sign-out')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#worlds-account .world-row')).toHaveCount(0);
    await page.locator('#worlds-solo .world-row').click();
    await menu(page, '내 덱코');
    await page.getByRole('button', { name: '계정에 복사', exact: true }).click();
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
    await second.locator('#account-sign-out').click();
    await expect(second.locator('#decko-login')).toBeVisible();
    await second.reload();
    await expect(second.locator('#decko-login')).toBeVisible();
    await expect(second.locator('.world-row')).toHaveCount(0);
    expect(await second.evaluate(() => localStorage.getItem('deckoland-worlds'))).toBeNull();
  } finally {
    await phone.close();
  }
});
