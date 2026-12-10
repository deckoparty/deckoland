import type { AccountState } from '../shared/account';

export const offlineAccount: AccountState = { available: false, signedIn: false, worlds: [] };

export async function readAccount(): Promise<AccountState> {
  try {
    if (__BUILD_TARGET__ === 'solo') return offlineAccount;
    const response = await fetch('/api/account', { cache: 'no-store', signal: AbortSignal.timeout(4500) });
    return response.ok ? ((await response.json()) as AccountState) : offlineAccount;
  } catch {
    return offlineAccount;
  }
}

export function googleSignIn(room = ''): void {
  location.assign(`/auth/google${room ? `?room=${encodeURIComponent(room)}` : ''}`);
}
