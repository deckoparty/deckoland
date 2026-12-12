export const SESSION_SECONDS = 60 * 60 * 24 * 30;
export const random = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');

export async function sha(value: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export async function digest(value: string) {
  return Array.from(await sha(value), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const landScope = (id: string) => digest(`land/${id}`);

type CookieType = 'oauth' | 'session' | 'challenge';

function cookieName(url: URL, type: CookieType): string {
  return `${url.protocol === 'https:' ? '__Host-' : ''}deckoland-${type}`;
}

export function cookie(request: Request, type: CookieType): string {
  const name = cookieName(new URL(request.url), type);
  return (
    request.headers
      .get('Cookie')
      ?.split(';')
      .find((part) => part.trimStart().startsWith(`${name}=`))
      ?.trimStart()
      .slice(name.length + 1) ?? ''
  );
}

export function setCookie(url: URL, type: CookieType, value: string, seconds: number): string {
  return `${cookieName(url, type)}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
}

export function privateResponse(status: number, data?: unknown, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return data === undefined ? new Response(null, { status, headers }) : Response.json(data, { status, headers });
}

// Bound both fixed-length and streamed uploads before parsing.
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let remaining = maxBytes;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      remaining -= value.byteLength;
      if (remaining < 0) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
}
