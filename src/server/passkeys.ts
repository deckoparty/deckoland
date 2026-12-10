import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

export const PASSKEY_TIMEOUT_MS = 120_000;
export const PASSKEY_SESSION_MS = 12 * 60 * 60 * 1000;

export interface SavedPasskey {
  id: string;
  userHandle: string;
  publicKey: string;
  counter: number;
}

export function passkeyContext(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') return null;
  return { expectedOrigin: url.origin, expectedRPID: url.hostname };
}

type Context = NonNullable<ReturnType<typeof passkeyContext>>;

export function registrationOptions(context: Context, name: string, room: string, slot: number) {
  return generateRegistrationOptions({
    rpName: '덱코랜드',
    rpID: context.expectedRPID,
    userName: `${name} · 마을 ${room.slice(0, 6)} / ${slot + 1}`,
    timeout: PASSKEY_TIMEOUT_MS,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
}

export function authenticationOptions(context: Context, credentials: SavedPasskey[]) {
  return generateAuthenticationOptions({
    rpID: context.expectedRPID,
    timeout: PASSKEY_TIMEOUT_MS,
    userVerification: 'required',
    allowCredentials: credentials.map(({ id }) => ({ id })),
  });
}

export async function registerPasskey(context: Context, challenge: string, userHandle: string, response: unknown) {
  const verification = await verifyRegistrationResponse({
    ...context,
    expectedChallenge: challenge,
    requireUserVerification: true,
    response: response as RegistrationResponseJSON,
  });
  if (!verification.verified) return null;
  const { id, publicKey, counter } = verification.registrationInfo.credential;
  return { id, userHandle, publicKey: isoBase64URL.fromBuffer(publicKey), counter } satisfies SavedPasskey;
}

export async function verifyPasskey(context: Context, challenge: string, key: SavedPasskey, response: unknown) {
  const assertion = response as AuthenticationResponseJSON;
  if (assertion.response.userHandle != null && assertion.response.userHandle !== key.userHandle) return null;
  const verification = await verifyAuthenticationResponse({
    ...context,
    expectedChallenge: challenge,
    requireUserVerification: true,
    response: assertion,
    credential: { id: key.id, publicKey: isoBase64URL.toBuffer(key.publicKey), counter: key.counter },
  });
  return verification.verified ? verification.authenticationInfo.newCounter : null;
}
