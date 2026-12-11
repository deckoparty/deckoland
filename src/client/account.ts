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

export function googleSignIn(room = '', link = false): void {
  if (__IOS_SOLO__) return;
  const query = new URLSearchParams();
  if (room) query.set('room', room);
  if (link && room) query.set('intent', 'link');
  location.assign(query.size ? `/auth/google?${query}` : '/auth/google');
}
