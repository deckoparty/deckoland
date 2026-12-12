// Cloudflare Worker entry: static assets plus the `/village` WebSocket upgrade,
// which is routed to the Durable Object named after the room code.
import { INVITE_PATTERN } from '../shared/content';
import { allowedVillageOrigin, IOS_ORIGIN } from '../shared/mobile';
import { accountRoutes, accountSession, WorldAccount } from './account';
import { DeckoIdentity } from './identity';
import { roomCode, VillageSpace } from './village';

export { DeckoIdentity, VillageSpace, WorldAccount };

type WorkerEnv = Env & import('./account').AccountEnv & { IOS_SIMULATOR?: string };

const isUpgrade = (request: Request) =>
  request.method === 'GET' && request.headers.get('upgrade')?.toLowerCase() === 'websocket';

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/account' || url.pathname === '/api/account/solo' || url.pathname.startsWith('/auth/'))
      return accountRoutes(request, env, url);
    if (url.pathname !== '/village') {
      if (request.headers.has('upgrade')) return new Response('Not found', { status: 404 });
      return env.ASSETS.fetch(request);
    }
    if (!isUpgrade(request)) return new Response('WebSocket only', { status: 426 });
    const origin = request.headers.get('origin');
    if (!allowedVillageOrigin(origin, url, env.IOS_SIMULATOR === '1'))
      return new Response('Forbidden', { status: 403 });
    const room = roomCode(url.searchParams.get('room'));
    if (!room || (url.hostname === 'land.decko.party' && !INVITE_PATTERN.test(room)))
      return new Response('Invalid room', { status: 400 });
    const headers = new Headers(request.headers);
    headers.delete('x-deckoland-account');
    headers.delete('x-deckoland-account-expiry');
    const session = origin === IOS_ORIGIN ? null : await accountSession(request, env);
    if (session) {
      headers.set('x-deckoland-account', session.id);
      headers.set('x-deckoland-account-expiry', String(session.exp));
    }
    headers.delete('cookie');
    return env.VILLAGES.get(env.VILLAGES.idFromName(room)).fetch(new Request(request, { headers }));
  },
} satisfies ExportedHandler<WorkerEnv>;
