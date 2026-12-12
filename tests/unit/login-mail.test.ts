import { expect, test } from 'bun:test';
import { countMail, loginMessage, sendResend } from '../../src/server/login-mail';

const mail = loginMessage('player@example.org', '004201', 'land.decko.party');

test('mail reservations block before exceeding the daily and monthly free tier, including UTC rollovers', () => {
  const day = '2026-12-30';
  const now = new Date(`${day}T23:59:59.999Z`);
  expect(countMail(undefined, now)).toEqual({ day, daily: 1, monthly: 1 });
  const last = { day, daily: 100, monthly: 2999 };
  expect(countMail({ day, daily: 99, monthly: 2998 }, now)).toEqual(last);
  expect(countMail(last, now)).toBe('daily');
  const next = new Date('2026-12-31T00:00:00Z');
  const full = { day: '2026-12-31', daily: 1, monthly: 3000 };
  expect(countMail(last, next)).toEqual(full);
  expect(countMail(full, next)).toBe('monthly');
  expect(countMail(full, new Date('2027-01-01T00:00:00Z'))).toEqual({ day: '2027-01-01', daily: 1, monthly: 1 });
});

test('Resend gets one text message from Decko Party with no redirect or key in the body', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const result = await sendResend('fixture-key', mail, async (url, init) => {
    request = { url, init };
    return Response.json({ id: 'accepted' });
  });
  expect(result).toBe('sent');
  expect(request?.url).toBe('https://api.resend.com/emails');
  expect(request?.init.method).toBe('POST');
  expect(request?.init.redirect).toBe('manual');
  expect(new Headers(request?.init.headers).get('Authorization')).toBe('Bearer fixture-key');
  expect(JSON.parse(String(request?.init.body))).toEqual({
    from: 'Decko Party <login@decko.party>',
    to: 'player@example.org',
    subject: 'Decko Party 인증번호',
    text: expect.stringContaining('@land.decko.party #004201'),
  });
  expect(request?.init.body).not.toContain('fixture-key');
});

test('only an accepted send can issue a challenge; throttle, quota and failure are distinct', async () => {
  for (const [name, result] of [
    ['daily_quota_exceeded', 'daily'],
    ['monthly_quota_exceeded', 'monthly'],
    ['rate_limit_exceeded', 'throttled'],
  ] as const) {
    expect(await sendResend('fixture', mail, async () => Response.json({ name }, { status: 429 }))).toBe(result);
  }
  for (const response of [
    Response.json({}),
    Response.json({ id: 'invalid' }, { status: 403 }),
    Response.json({ id: 'redirect' }, { status: 302, headers: { Location: 'https://example.org' } }),
    new Response('gateway error', { status: 502 }),
  ]) {
    expect(await sendResend('fixture', mail, async () => response)).toBe('failed');
  }
  let calls = 0;
  expect(
    await sendResend('fixture', mail, async () => {
      calls++;
      throw new Error('timeout');
    }),
  ).toBe('failed');
  expect(calls).toBe(1);
});
