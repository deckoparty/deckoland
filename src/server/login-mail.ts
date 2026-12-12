import { EMAIL_CODE_SECONDS } from '../shared/account';

export type MailCount = { day: string; daily: number; monthly: number };
export type MailLimit = 'daily' | 'monthly';

// Count attempts across all address shards, before any network call. Even a timeout
// may have delivered a code. Resend applies its own team-wide limits as well.
export function countMail(previous: MailCount | undefined, now: Date): MailCount | MailLimit {
  const day = now.toISOString().slice(0, 10);
  const daily = previous?.day === day ? previous.daily : 0;
  const monthly = previous && previous.day.slice(0, 7) === day.slice(0, 7) ? previous.monthly : 0;
  if (monthly >= 3000) return 'monthly';
  if (daily >= 100) return 'daily';
  return { day, daily: daily + 1, monthly: monthly + 1 };
}

export function loginMessage(email: string, code: string, hostname: string) {
  return {
    from: { name: 'Decko Party', email: 'login@decko.party' },
    to: email,
    subject: 'Decko Party 인증번호',
    text: `${email}로 요청한 Decko Party 인증번호입니다.\n\n${code}\n\n${EMAIL_CODE_SECONDS / 60}분 안에 요청한 화면에 입력해 주세요.\n인증번호는 누구에게도 알려 주지 마세요. 직접 요청하지 않았다면 이 메일을 무시해 주세요.\n\n@${hostname} #${code}`,
  };
}

export async function sendResend(
  key: string,
  mail: ReturnType<typeof loginMessage>,
  post: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<'sent' | 'failed' | 'throttled' | MailLimit> {
  try {
    const { from, ...message } = mail;
    const result = await post('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'manual',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...message, from: `${from.name} <${from.email}>` }),
      signal: AbortSignal.timeout(9000),
    });
    const data = (await result.json()) as { id?: unknown; name?: unknown };
    if (result.status === 429) {
      if (data.name === 'daily_quota_exceeded') return 'daily';
      if (data.name === 'monthly_quota_exceeded') return 'monthly';
      return 'throttled';
    }
    return result.ok && typeof data.id === 'string' && data.id ? 'sent' : 'failed';
  } catch {
    // Do not log message contents, relay provider errors or retry a possibly accepted request.
    return 'failed';
  }
}
