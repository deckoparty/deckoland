import { z } from 'zod';
import { EMAIL_CODE_SECONDS } from '../shared/account';
import { GAME_ORIGIN } from '../shared/mobile';
import { cookie, digest, privateResponse, random, readJson, SESSION_SECONDS, setCookie } from './auth-http';
import { type IdentityClient, identity } from './identity';

// Decko Party subjects are independent of products. A new client must explicitly
// register its own audience and trusted origins, never reuse the game's cookies.
export function deckoContext(url: URL): IdentityClient | null {
  if (url.origin !== GAME_ORIGIN && url.hostname !== 'localhost') return null;
  return { audience: 'deckoland', origin: url.origin };
}

function splitToken(value: string) {
  const match = /^([a-f0-9]{2})\.([a-f0-9]{64})$/.exec(value);
  return match ? { bucket: match[1]!, secret: match[2]! } : null;
}

export async function deckoSession(request: Request, env: Env, revoke = false) {
  const client = deckoContext(new URL(request.url));
  const token = splitToken(cookie(request, 'session'));
  if (!client || !token) return null;
  return identity(env, token.bucket).session(await digest(token.secret), client, revoke);
}

const requestSchema = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) });
const verifySchema = z.object({ code: z.string().regex(/^\d{6}$/) });

function loginCode() {
  // Rejection sampling keeps all six digits, including leading zeros, equally likely.
  let value: number;
  do {
    value = crypto.getRandomValues(new Uint32Array(1))[0]!;
  } while (value >= 4294000000);
  return String(value % 1000000).padStart(6, '0');
}

export async function emailRoute(request: Request, env: Env, url: URL) {
  const client = deckoContext(url);
  if (!client || request.method !== 'POST' || request.headers.get('origin') !== url.origin) return privateResponse(403);
  if (url.pathname === '/auth/email/request') {
    const parsed = requestSchema.safeParse(await readJson(request, 1024));
    if (!parsed.success) return privateResponse(400);
    const ip = request.headers.get('cf-connecting-ip') ?? 'local';
    if (!(await env.EMAIL_LOGIN_LIMIT.limit({ key: ip })).success) return privateResponse(429, { retryAfter: 60 });
    const email = parsed.data.email;
    const address = await digest(`decko.party/email/${email}`);
    const bucket = address.slice(0, 2);
    const shard = identity(env, bucket);
    const retryAfter = await shard.reserve(address);
    if (retryAfter) return privateResponse(429, { retryAfter });
    const token = random();
    const code = loginCode();
    try {
      await env.DECKO_MAIL.send({
        from: { name: 'Decko Party', email: 'login@decko.party' },
        to: email,
        subject: 'Decko Party 인증번호',
        text: `${email}로 요청한 Decko Party 인증번호입니다.\n\n${code}\n\n10분 안에 요청한 화면에 입력해 주세요.\n인증번호는 누구에게도 알려 주지 마세요. 직접 요청하지 않았다면 이 메일을 무시해 주세요.\n\n@${url.hostname} #${code}`,
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'E_RECIPIENT_PLAN_RESTRICTED')
        return privateResponse(422);
      return privateResponse(503);
    }
    // A failed delivery must not invalidate a previous code or create an account.
    await shard.begin(address, await digest(token), await digest(`${token}:${code}`), client);
    return privateResponse(204, undefined, [setCookie(url, 'challenge', `${bucket}.${token}`, EMAIL_CODE_SECONDS)]);
  }
  if (url.pathname !== '/auth/email/verify') return privateResponse(404);
  const token = splitToken(cookie(request, 'challenge'));
  const parsed = verifySchema.safeParse(await readJson(request, 256));
  if (!token || !parsed.success) return privateResponse(400);
  const session = random();
  const valid = await identity(env, token.bucket).verify(
    await digest(token.secret),
    await digest(`${token.secret}:${parsed.data.code}`),
    client,
    await digest(session),
  );
  if (!valid) return privateResponse(401);
  return privateResponse(204, undefined, [
    setCookie(url, 'challenge', '', 0),
    setCookie(url, 'session', `${token.bucket}.${session}`, SESSION_SECONDS),
  ]);
}
