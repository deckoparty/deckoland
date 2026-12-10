import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { PasskeyMode } from '../shared/protocol';

export function canUsePasskeys(): boolean {
  return (
    __BUILD_TARGET__ === 'web' &&
    location.hostname !== '127.0.0.1' &&
    location.hostname !== '[::1]' &&
    window.isSecureContext &&
    browserSupportsWebAuthn()
  );
}

export async function passkeyProof(mode: PasskeyMode, options: unknown) {
  return mode === 'register'
    ? startRegistration({ optionsJSON: options as Parameters<typeof startRegistration>[0]['optionsJSON'] })
    : startAuthentication({ optionsJSON: options as Parameters<typeof startAuthentication>[0]['optionsJSON'] });
}
