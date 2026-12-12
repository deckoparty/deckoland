import type { AccountState } from '../shared/account';
import type { PasskeyMode } from '../shared/protocol';
import { passkeyProof } from './passkeys';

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

export async function deckoSignIn(mode: PasskeyMode) {
  const options = await fetch(`/auth/decko/${mode}`, { method: 'POST', signal: AbortSignal.timeout(10000) });
  if (!options.ok) throw new Error('challenge');
  const proof = await passkeyProof(mode, await options.json());
  const result = await fetch('/auth/decko/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(proof),
    signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw new Error('proof');
}

export function googleSignIn(room = '', link = false): void {
  if (__IOS_SOLO__) return;
  const query = new URLSearchParams();
  if (room) query.set('room', room);
  if (link && room) query.set('intent', 'link');
  location.assign(query.size ? `/auth/google?${query}` : '/auth/google');
}
