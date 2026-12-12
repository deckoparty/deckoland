import { expect, test } from '@playwright/test';

test('phone menu offers native village sharing and a manual copy fallback @smoke', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await phone.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          document.documentElement.dataset.testShare = data.url;
        },
      });
      Object.defineProperty(Navigator.prototype, 'clipboard', {
        configurable: true,
        get: () => ({
          writeText: async () => {
            throw new DOMException('Blocked', 'NotAllowedError');
          },
        }),
      });
    });
    await page.goto('/?test&intro');
    await page.locator('#arrival-new').tap();
    await page.locator('#world-name').fill('작은 섬');
    await page.locator('#arrival-name').fill('솔잎');
    await page.locator('#world-submit').tap();
    await expect(page.locator('#arrival')).toBeHidden();
    await page.getByRole('button', { name: '메뉴', exact: true }).tap();
    await page.getByRole('button', { name: '마을 공유', exact: true }).tap();
    const share = page.getByRole('dialog', { name: '마을 공유', exact: true });
    await expect(share.locator('#shareVillageName')).toHaveText('작은 섬');
    await share.getByRole('button', { name: '공유하기', exact: true }).tap();
    const native = await page.locator('html').getAttribute('data-test-share');
    expect(native).toMatch(/^https?:\/\/[^/]+\/#space=[a-f0-9]{32}$/);
    await share.getByRole('button', { name: '초대 링크 복사' }).tap();
    await expect(share.getByRole('textbox', { name: '초대 링크' })).toHaveValue(native!);
    await expect(share.getByRole('textbox', { name: '초대 링크' })).toBeFocused();
    await expect(share.getByRole('status')).toContainText('직접 복사해 주세요.');
    await share.getByRole('button', { name: '메뉴로 돌아가기' }).tap();
    await expect(page.getByRole('button', { name: '마을 공유', exact: true })).toBeVisible();
  } finally {
    await phone.close();
  }
});

test('solo worlds explain that there is no invitation to copy', async ({ page }) => {
  await page.goto('/?test');
  await expect(page.locator('#loading')).toBeHidden();
  await page.getByRole('button', { name: '메뉴', exact: true }).click();
  await page.getByRole('button', { name: '마을 공유', exact: true }).click();
  const share = page.getByRole('dialog', { name: '마을 공유', exact: true });
  await expect(share.getByText(/이 브라우저에만 저장/)).toBeVisible();
  await expect(share.getByRole('button', { name: '초대 링크 복사' })).toBeHidden();
});
