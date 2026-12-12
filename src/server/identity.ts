import { DurableObject } from 'cloudflare:workers';
import { EMAIL_CODE_SECONDS, EMAIL_RESEND_SECONDS } from '../shared/account';
import { random, SESSION_SECONDS } from './auth-http';
import { countMail, type MailCount } from './login-mail';

export type IdentityClient = { audience: string; origin: string };
export function identity(env: Env, bucket: string) {
  return env.IDENTITIES.get(env.IDENTITIES.idFromName(`decko.party/email/v1/${bucket}`));
}

// A stable shard for a normalized mailbox, not a village or a particular app.
// Registration, consuming a code, and issuing the session are one transaction.
export class DeckoIdentity extends DurableObject {
  private get sql() {
    return this.ctx.storage.sql;
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS accounts (address TEXT PRIMARY KEY, subject TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS deliveries (address TEXT PRIMARY KEY, next INTEGER, count INTEGER, expires INTEGER);
      CREATE TABLE IF NOT EXISTS codes (challenge TEXT PRIMARY KEY, address TEXT UNIQUE, proof TEXT, audience TEXT, origin TEXT, attempts INTEGER, expires INTEGER);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, subject TEXT, audience TEXT, origin TEXT, expires INTEGER);
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
    `);
  }

  // Only the shared 'resend' object is used for this synchronous reservation.
  reserveMail() {
    const kv = this.ctx.storage.kv;
    const usage = countMail(kv.get<MailCount>('usage'), new Date());
    if (typeof usage === 'string') return usage;
    kv.put('usage', usage);
    return null;
  }

  // Reserve before delivery, including failures. One budget across all clients
  // and edge locations prevents repeated mail to the same address.
  reserve(address: string) {
    const now = Math.floor(Date.now() / 1000);
    this.sql.exec('DELETE FROM codes WHERE expires <= ?', now);
    this.sql.exec('DELETE FROM deliveries WHERE expires <= ?', now);
    const [last] = this.sql
      .exec<{ next: number; count: number; expires: number }>(
        'SELECT next,count,expires FROM deliveries WHERE address=?',
        address,
      )
      .toArray();
    if (last && last.count >= 5) return last.expires - now;
    if (last && last.next > now) return last.next - now;
    this.sql.exec(
      `INSERT INTO deliveries VALUES (?,?,1,?)
      ON CONFLICT(address) DO UPDATE SET next=excluded.next,count=count+1`,
      address,
      now + EMAIL_RESEND_SECONDS,
      now + 3600,
    );
    return 0;
  }

  begin(address: string, challenge: string, proof: string, client: IdentityClient) {
    this.sql.exec(
      'INSERT OR REPLACE INTO codes VALUES (?,?,?,?,?,5,?)',
      challenge,
      address,
      proof,
      client.audience,
      client.origin,
      Math.floor(Date.now() / 1000) + EMAIL_CODE_SECONDS,
    );
  }

  verify(challenge: string, proof: string, client: IdentityClient, sessionHash: string) {
    return this.ctx.storage.transactionSync(() => {
      const now = Math.floor(Date.now() / 1000);
      const [entry] = this.sql
        .exec<{ address: string; proof: string }>(
          `UPDATE codes SET attempts=attempts-1 WHERE challenge=? AND audience=? AND origin=? AND attempts>0 AND expires>?
        RETURNING address,proof`,
          challenge,
          client.audience,
          client.origin,
          now,
        )
        .toArray();
      if (!entry) return false;
      const encode = new TextEncoder();
      if (!crypto.subtle.timingSafeEqual(encode.encode(entry.proof), encode.encode(proof))) return false;
      this.sql.exec('DELETE FROM codes WHERE challenge=?', challenge);
      this.sql.exec('INSERT OR IGNORE INTO accounts VALUES (?,?)', entry.address, random());
      this.sql.exec('DELETE FROM sessions WHERE expires <= ?', now);
      this.sql.exec(
        `INSERT INTO sessions SELECT ?,subject,?,?,? FROM accounts WHERE address=?`,
        sessionHash,
        client.audience,
        client.origin,
        now + SESSION_SECONDS,
        entry.address,
      );
      return true;
    });
  }

  session(hash: string, client: IdentityClient, revoke: boolean) {
    if (revoke) {
      this.sql.exec(
        'DELETE FROM sessions WHERE hash=? AND audience=? AND origin=?',
        hash,
        client.audience,
        client.origin,
      );
      return null;
    }
    const [row] = this.sql
      .exec<{ subject: string; expires: number }>(
        'SELECT subject,expires FROM sessions WHERE hash=? AND audience=? AND origin=? AND expires>?',
        hash,
        client.audience,
        client.origin,
        Math.floor(Date.now() / 1000),
      )
      .toArray();
    return row ? { id: row.subject, exp: row.expires, decko: true } : null;
  }
}
