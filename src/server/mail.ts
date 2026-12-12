import { cellCenter } from '../shared/gardening';
import {
  GIFT_ITEMS,
  type Gift,
  houseMailbox,
  INBOX_LIMIT,
  LETTER_LENGTH,
  MAIL_REACH,
  type MailRequest,
  type MailResponse,
} from '../shared/mail';
import { POCKET_MAX } from '../shared/shop';
import { villageMap } from '../shared/village';
import { cleanText, isIndoors, type Space, type User } from './rules';

export class VillagePost {
  constructor(private readonly sql: SqlStorage) {}

  unread(hash: string): number {
    return this.sql
      .exec<{ n: number }>('SELECT count(*) AS n FROM village_letters WHERE recipient = ? AND unread = 1', hash)
      .one().n;
  }

  handle(
    request: MailRequest,
    user: User,
    space: Space,
    now: number,
  ): { reply: MailResponse; recipient?: string; transferred?: boolean } {
    const result = (ok: boolean, message: string) => ({
      reply: { type: 'mail-result' as const, id: request.id, ok, message },
    });
    const target = request.type === 'mail-open' ? user.profile : space.profiles.find((p) => p.slot === request.slot);
    const door = target && villageMap.homes[target.slot]?.door;
    if (!target || !door) return result(false, '아직 주민이 살지 않는 집이에요.');
    if (request.type === 'mail-send' && target.hash === user.profile.hash)
      return result(false, '내 우체통에는 편지를 남길 수 없어요.');
    const { x, y } = user.player;
    let box = houseMailbox(door);
    // The destination is not necessarily the mailbox the sender is standing beside.
    if (request.type === 'mail-send' && request.fromHouse !== undefined) {
      const home = villageMap.homes[request.fromHouse];
      if (request.dropbox !== undefined || !home || !space.profiles.some((p) => p.slot === request.fromHouse))
        return result(false, '보내는 우체통을 다시 확인해 주세요.');
      box = houseMailbox(home.door);
    }
    if (request.type === 'mail-send' && request.dropbox !== undefined) {
      if (space.ground.objects[request.dropbox]?.kind !== 'mailbox') return result(false, '그 우체통은 옮겨졌어요.');
      box = cellCenter(request.dropbox);
    }
    if (isIndoors(user, now) || x == null || y == null || Math.hypot(x - box.x, y - box.y) > MAIL_REACH)
      return result(false, '집 앞 우체통에 가까이 가 보세요.');

    if (request.type === 'mail-open') {
      const letters = this.sql
        .exec<{ sequence: number; sender: string; text: string; sentAt: number; unread: number; gift: Gift | null }>(
          'SELECT l.sequence, l.sender, l.body AS text, l.sent_at AS sentAt, l.unread, g.gift FROM village_letters l LEFT JOIN village_gifts g USING (author, request_id, recipient) WHERE l.recipient = ? ORDER BY l.sequence DESC LIMIT ?',
          user.profile.hash,
          INBOX_LIMIT,
        )
        .toArray()
        .map((row) => ({ ...row, unread: row.unread === 1 }));
      this.sql.exec('UPDATE village_letters SET unread = 0 WHERE recipient = ? AND unread = 1', user.profile.hash);
      return { reply: { type: 'mail-inbox', id: request.id, letters }, recipient: user.profile.hash };
    }

    const text = cleanText(request.text, LETTER_LENGTH);
    const gift = request.gift;
    if (!text && (!gift || request.text.trim())) return result(false, '내용을 한 줄 이상 적어 주세요.');
    const author = user.profile.hash;
    const message = gift ? '선물을 보냈어요.' : '편지를 남겼어요.';
    const delivery = this.sql
      .exec<{ recipient: string; gift: Gift }>(
        'SELECT recipient, gift FROM village_gifts WHERE author = ? AND request_id = ?',
        author,
        request.id,
      )
      .toArray()[0];
    if (delivery)
      return delivery.recipient === target.hash && delivery.gift === gift
        ? result(true, message)
        : result(false, '편지를 다시 써 주세요.');
    const existing = this.sql
      .exec<{ recipient: string }>(
        'SELECT recipient FROM village_letters WHERE author = ? AND request_id = ?',
        author,
        request.id,
      )
      .toArray()[0];
    if (existing)
      return !gift && existing.recipient === target.hash
        ? result(true, message)
        : result(false, '편지를 다시 써 주세요.');

    const sent = this.sql
      .exec<{ sent_at: number }>(
        'SELECT sent_at FROM village_letters WHERE author = ? ORDER BY sequence DESC LIMIT 1',
        user.profile.hash,
      )
      .toArray()[0];
    if (sent && now - sent.sent_at < 1800) return result(false, '잠깐 뒤에 다시 보내 주세요.');
    if (gift) {
      const key = GIFT_ITEMS[gift];
      if (user.profile.pocket[key] < 1) return result(false, '보관함에 선물이 남아 있지 않아요.');
      if (target.pocket[key] >= POCKET_MAX) return result(false, '상대의 보관함에 자리가 없어요.');
      this.sql.exec(
        'INSERT INTO village_gifts (author, request_id, recipient, gift) VALUES (?, ?, ?, ?)',
        author,
        request.id,
        target.hash,
        gift,
      );
      user.profile.pocket[key]--;
      target.pocket[key]++;
    }
    // Keep the most recent letters. Bodies, tokens, and unread state never enter shared world snapshots.
    this.sql.exec(
      'INSERT INTO village_letters (recipient, author, request_id, sender, body, sent_at) VALUES (?, ?, ?, ?, ?, ?)',
      target.hash,
      user.profile.hash,
      request.id,
      user.profile.name,
      text ?? '',
      now,
    );
    this.sql.exec(
      'DELETE FROM village_letters WHERE recipient = ? AND sequence IN (SELECT sequence FROM village_letters WHERE recipient = ? ORDER BY sequence DESC LIMIT -1 OFFSET ?)',
      target.hash,
      target.hash,
      INBOX_LIMIT,
    );
    return { ...result(true, message), recipient: target.hash, transferred: !!gift };
  }
}
