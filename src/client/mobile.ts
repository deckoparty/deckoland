import { GAME_ORIGIN, mobileInvite } from '../shared/mobile';

export const isIosApp = __BUILD_TARGET__ === 'ios';

export function networkOrigin(): string {
  return isIosApp ? (__IOS_TEST_PORT__ ? `http://127.0.0.1:${__IOS_TEST_PORT__}` : GAME_ORIGIN) : location.origin;
}

export async function watchAppInvites(receive: (room: string) => void): Promise<void> {
  if (!isIosApp) return;
  const { App } = await import('@capacitor/app');
  const accept = (url?: string) => {
    const room = url && mobileInvite(url);
    if (room) receive(room);
  };
  await App.addListener('appUrlOpen', ({ url }) => accept(url));
  accept((await App.getLaunchUrl())?.url);
}

export async function shareFromApp(title: string, url: string): Promise<void> {
  const { Share } = await import('@capacitor/share');
  try {
    await Share.share({ title, url });
  } catch (error) {
    if (!(error instanceof Error && error.message === 'Share canceled')) throw error;
  }
}
