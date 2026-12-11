import { INVITE_PATTERN } from './content';

export const GAME_ORIGIN = 'https://land.decko.party';
export const IOS_ORIGIN = 'capacitor://deckoland.localhost';

export function allowedVillageOrigin(origin: string | null, target: URL, iosSimulator = false): boolean {
  const appTarget =
    target.origin === GAME_ORIGIN ||
    (iosSimulator &&
      target.protocol === 'http:' &&
      ['127.0.0.1', 'localhost'].includes(target.hostname) &&
      !!target.port);
  return origin === target.origin || (appTarget && origin === IOS_ORIGIN);
}

/** An app launch link can select a village, never authenticate a resident or trigger an action. */
export function mobileInvite(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.username || url.password) return null;
    const room =
      url.origin === GAME_ORIGIN && url.pathname === '/'
        ? new URLSearchParams(url.hash.slice(1)).get('space')
        : url.protocol === 'deckoland:' && url.host === 'invite' && (url.pathname === '' || url.pathname === '/')
          ? url.searchParams.get('space')
          : null;
    return room && INVITE_PATTERN.test(room) ? room.toLowerCase() : null;
  } catch {
    return null;
  }
}
