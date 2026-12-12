import { DurableObject } from 'cloudflare:workers';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import type { AccountState, AccountWorld, SoloWorld } from '../shared/account';
import { ROOM_PATTERN } from '../shared/content';
import { type CloudSave, soloRequest } from '../shared/solo-cloud';
import {
  cookie,
  digest,
  landScope,
  privateResponse,
  random,
  readJson,
  SESSION_SECONDS,
  setCookie,
  sha,
} from './auth-http';
import { deckoContext, deckoSession, emailRoute } from './email-login';

const LOGIN_SECONDS = 600;
const issuer = 'deckoland';
const google = 'https://accounts.google.com';
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const encoder = new TextEncoder();
export const accountPattern = /^[a-f0-9]{64}$/;

export interface AccountEnv extends Env {
  RESEND_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ACCOUNT_SESSION_KEY?: string;
}

export interface AccountSession {
  id: string;
  exp: number;
  decko?: boolean;
}

export class WorldAccount extends DurableObject {
  private get solo() {
    const sql = this.ctx.storage.sql;
    sql.exec(
      'CREATE TABLE IF NOT EXISTS solo (id TEXT PRIMARY KEY, title TEXT, revision INTEGER, data TEXT, updated INTEGER)',
    );
    return sql;
  }

  soloList(): SoloWorld[] {
    return this.solo
      .exec<{ id: string; title: string; revision: number }>(
        'SELECT id, title, revision FROM solo ORDER BY updated DESC, id',
      )
      .toArray();
  }

  readSolo(id: string): CloudSave | null {
    const [row] = this.solo
      .exec<{ title: string; revision: number; data: string }>(
        'SELECT title, revision, data FROM solo WHERE id = ?',
        id,
      )
      .toArray();
    return row ? { ...row, id, data: JSON.parse(row.data) } : null;
  }

  saveSolo({ id, title, revision, data }: CloudSave): number | 'full' | 'conflict' {
    // One synchronous turn on this account. A missing save is never an update.
    const sql = this.solo;
    const [prior] = sql
      .exec<{ title: string; revision: number; data: string }>(
        'SELECT title, revision, data FROM solo WHERE id = ?',
        id,
      )
      .toArray();
    const json = JSON.stringify(data);
    if (prior?.data === json && prior.title === title) return prior.revision;
    if ((prior?.revision ?? 0) !== revision) return 'conflict';
    if (!prior && this.soloList().length >= 32) return 'full';
    sql.exec('INSERT OR REPLACE INTO solo VALUES (?, ?, ?, ?, ?)', id, title, revision + 1, json, Date.now());
    return revision + 1;
  }

  remember(world: AccountWorld): void {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY, data TEXT NOT NULL, seen INTEGER NOT NULL)',
    );
    this.ctx.storage.sql.exec(
      'INSERT INTO worlds (id, data, seen) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, seen=excluded.seen',
      world.id,
      JSON.stringify(world),
      Date.now(),
    );
  }

  list(): AccountWorld[] {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY, data TEXT NOT NULL, seen INTEGER NOT NULL)',
    );
    return this.ctx.storage.sql
      .exec<{ data: string }>('SELECT data FROM worlds ORDER BY seen DESC, id')
      .toArray()
      .map(({ data }) => JSON.parse(data) as AccountWorld);
  }
}

export function accountFor(env: AccountEnv, id: string) {
  return env.ACCOUNTS.get(env.ACCOUNTS.idFromName(id));
}

function configured(env: AccountEnv) {
  const { GOOGLE_CLIENT_ID: client, GOOGLE_CLIENT_SECRET: secret, ACCOUNT_SESSION_KEY: key } = env;
  return client && secret && key && key.length >= 32 ? { client, secret, key: encoder.encode(key) } : null;
}

function redirect(url: URL, path: string, cookies: string[]): Response {
  const headers = new Headers({
    Location: new URL(path, url).href,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers });
}

const sign = (key: Uint8Array, audience: string, seconds: number, payload: Record<string, string>) =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
    .sign(key);

const verify = async (token: string, key: Uint8Array, audience: string) =>
  (await jwtVerify(token, key, { issuer, audience, algorithms: ['HS256'], requiredClaims: ['exp'] })).payload;

export async function accountSession(request: Request, env: AccountEnv): Promise<AccountSession | null> {
  const token = cookie(request, 'session');
  if (token.split('.').length === 2) return deckoSession(request, env);
  const config = configured(env);
  if (!config) return null;
  if (!token) return null;
  try {
    const { sub, exp } = await verify(token, config.key, 'session');
    if (typeof sub === 'string' && accountPattern.test(sub) && typeof exp === 'number') return { id: sub, exp };
  } catch {
    // Not signed in, including expired and malformed credentials.
  }
  return null;
}

export async function accountRoutes(request: Request, env: AccountEnv, url: URL): Promise<Response> {
  const config = configured(env);
  if (url.pathname.startsWith('/auth/email/')) return emailRoute(request, env, url);
  if (url.pathname.startsWith('/auth/decko/')) return privateResponse(404);
  if (url.pathname === '/api/account/solo') {
    if (request.method !== 'POST' || request.headers.get('origin') !== url.origin) return privateResponse(403);
    const session = await accountSession(request, env);
    if (!session || request.headers.get('x-deckoland-scope') !== (await landScope(session.id)))
      return privateResponse(401);
    const body = soloRequest.safeParse(await readJson(request, 512 * 1024));
    if (!body.success) return privateResponse(400);
    const account = accountFor(env, session.id);
    if (body.data.op === 'read') {
      const save = await account.readSolo(body.data.id);
      return save ? privateResponse(200, save) : privateResponse(404);
    }
    const revision = await account.saveSolo(body.data);
    if (revision === 'conflict') return privateResponse(409);
    if (revision === 'full') return privateResponse(422);
    return privateResponse(200, { revision });
  }
  if (url.pathname === '/api/account' && request.method === 'GET') {
    const session = await accountSession(request, env);
    return Response.json(
      {
        available: !!config,
        signedIn: !!session,
        ...(deckoContext(url) && { decko: true }),
        ...(session && {
          scope: await landScope(session.id),
          provider: session.decko ? 'decko' : 'google',
          solo: await accountFor(env, session.id).soloList(),
        }),
        worlds: session ? await accountFor(env, session.id).list() : [],
      } satisfies AccountState,
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (url.pathname === '/auth/logout' && request.method === 'POST' && request.headers.get('origin') === url.origin) {
    await deckoSession(request, env, true);
    return privateResponse(204, undefined, [setCookie(url, 'session', '', 0)]);
  }
  if (!config) return redirect(url, '/?login=unavailable', []);
  const redirectUri = new URL('/auth/google/callback', url).href;
  if (url.pathname === '/auth/google' && request.method === 'GET') {
    const state = random();
    const nonce = random();
    const verifier = random();
    const challenge = btoa(String.fromCharCode(...(await sha(verifier))))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
    const params = new URLSearchParams({
      client_id: config.client,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    const requestedRoom = url.searchParams.get('room') ?? '';
    const room = ROOM_PATTERN.test(requestedRoom) ? requestedRoom.toLowerCase() : '';
    const intent = room && url.searchParams.get('intent') === 'link' ? 'link' : 'success';
    const signed = await sign(config.key, 'oauth', LOGIN_SECONDS, { state, nonce, verifier, room, intent });
    return redirect(url, `${google}/o/oauth2/v2/auth?${params}`, [setCookie(url, 'oauth', signed, LOGIN_SECONDS)]);
  }
  if (url.pathname !== '/auth/google/callback' || request.method !== 'GET')
    return new Response('Not found', { status: 404 });
  const cookies = [setCookie(url, 'oauth', '', 0)];
  try {
    const { state, nonce, verifier, room, intent } = await verify(cookie(request, 'oauth'), config.key, 'oauth');
    const code = url.searchParams.get('code');
    if (
      !code ||
      !state ||
      state !== url.searchParams.get('state') ||
      typeof nonce !== 'string' ||
      typeof verifier !== 'string'
    )
      return redirect(url, '/?login=failed', cookies);
    const result = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: config.client,
        client_secret: config.secret,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) return redirect(url, '/?login=failed', cookies);
    const token = await result.json<{ id_token?: unknown }>();
    if (typeof token.id_token !== 'string') return redirect(url, '/?login=failed', cookies);
    const { payload } = await jwtVerify(token.id_token, keys, {
      algorithms: ['RS256'],
      issuer: [google, 'accounts.google.com'],
      audience: config.client,
      requiredClaims: ['exp', 'sub', 'iat'],
    });
    if (!payload.sub || payload.nonce !== nonce || (payload.azp && payload.azp !== config.client))
      return redirect(url, '/?login=failed', cookies);
    const sub = await digest(`deckoland/google/${payload.sub}`);
    cookies.push(
      setCookie(url, 'session', await sign(config.key, 'session', SESSION_SECONDS, { sub }), SESSION_SECONDS),
    );
    const hasRoom = typeof room === 'string' && ROOM_PATTERN.test(room);
    const continuation = hasRoom && intent === 'link' ? 'link' : 'success';
    return redirect(url, `/?login=${continuation}${hasRoom ? `#space=${room}` : ''}`, cookies);
  } catch {
    return redirect(url, '/?login=failed', cookies);
  }
}
