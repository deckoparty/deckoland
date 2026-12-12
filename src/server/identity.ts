import { DurableObject } from 'cloudflare:workers';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { GAME_ORIGIN } from '../shared/mobile';
import { cookie, digest, landScope, privateResponse, random, readJson, SESSION_SECONDS, setCookie } from './auth-http';
import {
  authenticationOptions,
  PASSKEY_TIMEOUT_MS,
  registerPasskey,
  type SavedPasskey,
  verifyPasskey,
} from './passkeys';

// Share the relying party, not a parent-domain cookie. New clients must explicitly
// opt in with their own origin check and session audience.
export function deckoContext(url: URL) {
  if (url.origin === GAME_ORIGIN) return { expectedOrigin: GAME_ORIGIN, expectedRPID: 'decko.party' };
  if (url.hostname === 'localhost') return { expectedOrigin: url.origin, expectedRPID: 'localhost' };
  return null;
}

type Context = NonNullable<ReturnType<typeof deckoContext>>;
type Attempt = { origin: string; challenge: string; userHandle?: string };
const lifetime = PASSKEY_TIMEOUT_MS / 1000 + 5;

// A shard for short-lived challenges, or one subject's credentials and sessions.
// No village data or resident tokens live here.
export class DeckoIdentity extends DurableObject {
  private get sql() {
    return this.ctx.storage.sql;
  }

  begin(hash: string, attempt: Attempt) {
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (hash TEXT PRIMARY KEY, data TEXT, expires INTEGER)');
    this.sql.exec('DELETE FROM attempts WHERE expires <= ?', Date.now());
    this.sql.exec('INSERT INTO attempts VALUES (?, ?, ?)', hash, JSON.stringify(attempt), Date.now() + lifetime * 1000);
  }

  consume(hash: string): Attempt | null {
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (hash TEXT PRIMARY KEY, data TEXT, expires INTEGER)');
    const [row] = this.sql
      .exec<{ data: string }>('DELETE FROM attempts WHERE hash = ? AND expires > ? RETURNING data', hash, Date.now())
      .toArray();
    return row ? JSON.parse(row.data) : null;
  }

  async authenticate(context: Context, attempt: Attempt, proof: { id: string }, sessionHash: string) {
    const storage = this.ctx.storage;
    const saved = storage.kv.get<SavedPasskey>('passkey');
    let key: SavedPasskey;
    if (attempt.userHandle) {
      if (saved) return false;
      const result = await registerPasskey(context, attempt.challenge, attempt.userHandle, proof);
      if (!result || result.id !== proof.id) return false;
      key = result;
    } else {
      if (!saved || saved.id !== proof.id) return false;
      const counter = await verifyPasskey(context, attempt.challenge, saved, proof);
      if (counter === null) return false;
      key = { ...saved, counter };
    }
    // No intervening registration or counter change while crypto was running.
    const current = storage.kv.get<SavedPasskey>('passkey');
    if (current?.id !== saved?.id || current?.counter !== saved?.counter) return false;
    storage.kv.put('passkey', key);
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, origin TEXT, exp INTEGER)');
    const now = Math.floor(Date.now() / 1000);
    this.sql.exec('DELETE FROM sessions WHERE exp <= ?', now);
    this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', sessionHash, context.expectedOrigin, now + SESSION_SECONDS);
    return true;
  }

  session(hash: string, origin: string, revoke: boolean) {
    if (!this.ctx.storage.kv.get('passkey')) return null;
    if (revoke) {
      this.sql.exec('DELETE FROM sessions WHERE hash = ? AND origin = ?', hash, origin);
      return null;
    }
    const [row] = this.sql
      .exec<{ exp: number }>('SELECT exp FROM sessions WHERE hash = ? AND origin = ?', hash, origin)
      .toArray();
    return row && row.exp * 1000 > Date.now() ? row.exp : null;
  }
}

function identity(env: Env, name: string) {
  return env.IDENTITIES.get(env.IDENTITIES.idFromName(name));
}

export async function deckoSession(request: Request, env: Env, revoke = false) {
  const url = new URL(request.url);
  const match = /^([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(cookie(request, 'session'));
  if (!match || !deckoContext(url)) return null;
  const id = match[1]!;
  const exp = await identity(env, id).session(await digest(match[2]!), url.origin, revoke);
  return exp ? { id, exp, decko: true } : null;
}

export async function passkeyRoute(request: Request, env: Env, url: URL) {
  const context = deckoContext(url);
  if (!context || request.method !== 'POST' || request.headers.get('origin') !== url.origin)
    return privateResponse(403);
  if (url.pathname === '/auth/decko/register' || url.pathname === '/auth/decko/sign-in') {
    const token = random();
    const hash = await digest(token);
    const userID = crypto.getRandomValues(new Uint8Array(32));
    const subject = await digest(`decko.party/account/${isoBase64URL.fromBuffer(userID)}`);
    const label = (await landScope(subject)).slice(0, 8);
    const options = url.pathname.endsWith('/register')
      ? await generateRegistrationOptions({
          rpName: 'Decko',
          rpID: context.expectedRPID,
          userID,
          userName: `Decko · ${label}`,
          timeout: PASSKEY_TIMEOUT_MS,
          attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        })
      : await authenticationOptions(context, []);
    await identity(env, `attempts:${hash.slice(0, 2)}`).begin(hash, {
      origin: url.origin,
      challenge: options.challenge,
      userHandle: 'user' in options ? options.user.id : undefined,
    });
    return privateResponse(200, options, [setCookie(url, 'challenge', token, lifetime)]);
  }
  if (url.pathname !== '/auth/decko/finish') return privateResponse(404);
  const cookies = [setCookie(url, 'challenge', '', 0)];
  const failed = () => privateResponse(401, undefined, cookies);
  const token = cookie(request, 'challenge');
  if (!/^[a-f0-9]{64}$/.test(token)) return failed();
  const proof = (await readJson(request, 16384)) as { id: string; response?: { userHandle?: unknown } } | null;
  const hash = await digest(token);
  const attempt = await identity(env, `attempts:${hash.slice(0, 2)}`).consume(hash);
  if (!attempt || attempt.origin !== url.origin || typeof proof?.id !== 'string') return failed();
  const handle = attempt.userHandle ?? proof.response?.userHandle;
  if (typeof handle !== 'string' || !/^[\w-]{1,86}$/.test(handle)) return failed();
  const id = await digest(`decko.party/account/${handle}`);
  const secret = random();
  try {
    if (!(await identity(env, id).authenticate(context, attempt, proof, await digest(secret)))) return failed();
  } catch {
    return failed();
  }
  cookies.push(setCookie(url, 'session', `${id}.${secret}`, SESSION_SECONDS));
  return privateResponse(204, undefined, cookies);
}
