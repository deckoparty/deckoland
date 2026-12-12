import type { AccountState } from '../shared/account';

export const offlineAccount: AccountState = { available: false, signedIn: false, worlds: [] };

export async function readAccount(): Promise<AccountState> {
  try {
    if (__BUILD_TARGET__ !== 'web') return offlineAccount;
    const response = await fetch('/api/account', { cache: 'no-store', signal: AbortSignal.timeout(4500) });
    return response.ok ? ((await response.json()) as AccountState) : offlineAccount;
  } catch {
    return offlineAccount;
  }
}

export async function emailLogin(payload: { email: string } | { code: string }) {
  const send = 'email' in payload;
  const response = await fetch(send ? '/auth/email/request' : '/auth/email/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 204) return null;
  if (response.status === 429) {
    const { retryAfter } = (await response.json()) as { retryAfter: number };
    const wait = retryAfter > 60 ? `${Math.ceil(retryAfter / 60)}분` : `${retryAfter}초`;
    return `${wait} 뒤에 인증번호를 다시 요청해 주세요.`;
  }
  if (response.status === 400)
    return send ? '이메일 주소를 확인해 주세요.' : '인증번호를 이 화면에서 다시 요청해 주세요.';
  if (response.status === 401) return '번호가 맞지 않거나 만료됐어요. 가장 최근에 받은 번호를 확인해 주세요.';
  if (response.status === 422) return '현재는 사전 승인된 이메일 주소로만 인증번호를 보낼 수 있어요.';
  if (response.status === 503) return '지금은 인증 메일을 보낼 수 없어요. 잠시 뒤에 다시 시도해 주세요.';
  throw new Error('email');
}

export function googleSignIn(room = '', link = false): void {
  if (__IOS_SOLO__) return;
  const query = new URLSearchParams();
  if (room) query.set('room', room);
  if (link && room) query.set('intent', 'link');
  location.assign(query.size ? `/auth/google?${query}` : '/auth/google');
}
