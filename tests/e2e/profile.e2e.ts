import { expect, type Page, test } from '@playwright/test';

async function virtualPasskey(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

async function menu(page: Page, item: string) {
  await page.getByRole('button', { name: '메뉴', exact: true }).click();
  await page.getByRole('button', { name: item, exact: true }).click();
}

test('renames an existing resident and resumes the same house with a passkey on a fresh device @smoke', async ({
  browser,
  baseURL,
}, testInfo) => {
  const desktop = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 600 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await desktop.grantPermissions(['clipboard-read', 'clipboard-write']);
    const first = await desktop.newPage();
    const registered = await virtualPasskey(first);
    await first.goto('/?test&intro');
    await first.click('#arrival-new');
    await first.fill('#world-name', '함께 사는 섬');
    await first.locator('#arrival-name').fill('민트');
    await first.locator('[name="arrival-kind"][value="blue"]').check();
    await first.click('#world-submit');
    await expect(first.locator('#arrival')).toBeHidden();
    await menu(first, '내 덱코');
    await first.locator('#deckoStyleTab').click();
    await first.selectOption('#roof', 'mint');
    await first.click('#saveStyle');
    await expect(first.locator('#drawer')).toBeHidden();
    await menu(first, '내 덱코');
    await expect(first.locator('#profileName')).toHaveValue('민트');
    await first.locator('#profileName').fill('민트잎');
    await first.getByRole('button', { name: '이름 저장' }).click();
    await expect(first.locator('#rename-status')).toHaveText('이름을 바꿨어요.');
    await first.getByRole('button', { name: '패스키 등록' }).click();
    await expect(first.getByRole('button', { name: '패스키 바꾸기' })).toBeEnabled({ timeout: 10_000 });
    await first.screenshot({ path: testInfo.outputPath('profile-desktop.png'), animations: 'disabled' });
    await first.getByRole('button', { name: '초대 링크 복사' }).click();
    await expect(first.locator('#passkeyStatus')).toHaveText('초대 링크를 복사했어요.');
    const invite = new URL(await first.evaluate(() => navigator.clipboard.readText()));
    expect(invite.hash).toMatch(/^#space=[a-f0-9]{32}$/);
    invite.search = 'test&intro';
    const { credentials } = await registered.cdp.send('WebAuthn.getCredentials', {
      authenticatorId: registered.authenticatorId,
    });
    expect(credentials).toHaveLength(1);

    const second = await phone.newPage();
    const restored = await virtualPasskey(second);
    // Emulate a passkey synced to a fresh browser; no localStorage or cookies transfer.
    await restored.cdp.send('WebAuthn.addCredential', {
      authenticatorId: restored.authenticatorId,
      credential: credentials[0]!,
    });
    await second.goto(invite.href);
    await second.getByRole('button', { name: '패스키로 이어하기' }).tap();
    await expect(second.locator('#arrival-name')).toBeHidden();
    await second.screenshot({ path: testInfo.outputPath('sign-in-phone.png'), animations: 'disabled' });
    await second.getByRole('button', { name: '패스키로 입장' }).tap();
    await expect(second.locator('#arrival-resume-status')).toContainText('다른 탭이나 기기');
    await expect(second.locator('#arrival')).toBeVisible();

    await first.keyboard.press('Escape');
    await menu(first, '월드 나가기');
    await second.getByRole('button', { name: '패스키로 입장' }).tap();
    await expect(second.locator('#arrival')).toBeHidden();
    await expect(second.locator('#field canvas')).toBeFocused();
    await menu(second, '내 덱코');
    await expect(second.locator('#profileName')).toHaveValue('민트잎');
    await expect(second.getByRole('button', { name: '패스키 바꾸기' })).toBeEnabled();
    await second.screenshot({ path: testInfo.outputPath('profile-phone.png'), animations: 'disabled' });
    await second.keyboard.press('Escape');
    await menu(second, '내 덱코');
    await second.locator('#deckoStyleTab').click();
    await expect(second.locator('#kind')).toHaveValue('blue');
    await expect(second.locator('#roof')).toHaveValue('mint');
    expect(await second.evaluate(() => window.deckoTest.get().slot)).toBe(0);
    expect(await second.evaluate(() => localStorage.getItem('deckoland-worlds'))).not.toContain('"token"');
    await second.keyboard.press('Escape');
    await menu(second, '월드 나가기');
    await second.getByRole('button', { name: '함께 사는 섬 내가 만든 월드' }).tap();
    await second.getByRole('button', { name: '패스키로 입장' }).tap();
    await expect(second.locator('#arrival')).toBeHidden();
    expect(await second.evaluate(() => window.deckoTest.get().slot)).toBe(0);
  } finally {
    await desktop.close();
    await phone.close();
  }
});

test('renaming a solo resident survives reload without offering passkey registration', async ({ page }) => {
  await page.goto('/?test&intro');
  await page.evaluate(() => {
    const id = '1234567890abcdef1234567890abcdef';
    localStorage.setItem('deckoland-worlds', JSON.stringify({ [id]: { mode: 'solo', id, title: '숲의 섬' } }));
    localStorage.setItem(`deckoland-solo-${id}`, JSON.stringify({ name: '풀잎' }));
  });
  await page.reload();
  await page.getByRole('button', { name: '숲의 섬', exact: true }).click();
  await menu(page, '내 덱코');
  await expect(page.getByRole('button', { name: '패스키 등록' })).toBeHidden();
  await page.locator('#profileName').fill('새싹');
  await page.getByRole('button', { name: '이름 저장' }).click();
  await expect(page.locator('#rename-status')).toHaveText('이름을 바꿨어요.');
  await page.reload();
  await page.getByRole('button', { name: '숲의 섬', exact: true }).click();
  await menu(page, '내 덱코');
  await expect(page.locator('#profileName')).toHaveValue('새싹');
});
