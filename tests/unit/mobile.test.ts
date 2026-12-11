import { expect, test } from 'bun:test';
import { allowedVillageOrigin, GAME_ORIGIN, IOS_ORIGIN, mobileInvite } from '../../src/shared/mobile';

test('iOS WebSockets accept only Deckoland’s configured native app origin or the serving web origin', () => {
  const production = new URL('/village', GAME_ORIGIN);
  expect(allowedVillageOrigin(GAME_ORIGIN, production)).toBe(true);
  expect(allowedVillageOrigin(IOS_ORIGIN, production)).toBe(true);
  for (const origin of [null, 'null', 'https://other.test', 'capacitor://localhost', `${IOS_ORIGIN}.evil.test`])
    expect(allowedVillageOrigin(origin, production)).toBe(false);
  const local = new URL('http://127.0.0.1:8787/village');
  expect(allowedVillageOrigin(IOS_ORIGIN, local)).toBe(false);
  expect(allowedVillageOrigin(IOS_ORIGIN, local, true)).toBe(true);
  expect(allowedVillageOrigin(IOS_ORIGIN, new URL('http://elsewhere.test:8787/village'), true)).toBe(false);
});

test('iOS invites accept the app scheme and public village links without importing any credentials', () => {
  const room = 'b'.repeat(32);
  expect(mobileInvite(`${GAME_ORIGIN}/#space=${room}`)).toBe(room);
  expect(mobileInvite(`deckoland://invite?space=${room}`)).toBe(room);
  expect(mobileInvite(`https://other.test/#space=${room}`)).toBeNull();
  expect(mobileInvite(`${GAME_ORIGIN}/auth/google#space=${room}`)).toBeNull();
  expect(mobileInvite('deckoland://invite?space=short')).toBeNull();
});
