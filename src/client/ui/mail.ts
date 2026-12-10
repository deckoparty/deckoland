import { INBOX_LIMIT, LETTER_LENGTH, type MailResponse } from '../../shared/mail';
import type { Game } from '../app';
import { newWorldId } from '../world-library';
import { buttonEl, el } from './dom';

export function villageMail(game: Game, show: () => void) {
  const panel = el('mailPanel');
  const form = document.querySelector<HTMLFormElement>('#letterForm')!;
  const body = document.querySelector<HTMLTextAreaElement>('#letterBody')!;
  const status = el('letterStatus');
  const list = el('letterList');
  const send = buttonEl('letterSend');
  let destination: number | null = null;
  let pending = '';
  let timer = 0;
  let draft: { id: string; text: string } | null = null;

  body.maxLength = LETTER_LENGTH;
  el('mailLimit').textContent = `최근 편지 ${INBOX_LIMIT}통을 보관해.`;
  body.addEventListener('compositionstart', () => (game.composing = true));
  body.addEventListener('compositionend', () => (game.composing = false));

  function close(): void {
    window.clearTimeout(timer);
    destination = null;
    pending = '';
    draft = null;
    game.composing = false;
    body.value = '';
    list.replaceChildren();
    status.textContent = '';
    send.disabled = false;
    body.readOnly = false;
  }

  function request(id: string, text: string): void {
    pending = id;
    send.disabled = true;
    body.readOnly = true;
    status.textContent = text;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      pending = '';
      send.disabled = false;
      body.readOnly = false;
      status.textContent = '응답이 늦어. 연결을 확인하고 다시 시도해 줘.';
    }, 6000);
  }

  const connected = () => game.netStatus === 'online' && game.socket?.readyState === WebSocket.OPEN;

  function open(slot: number): void {
    close();
    destination = slot;
    const own = slot === game.slot;
    const resident = game.worldState?.homes.find((home) => home.slot === slot);
    const name = resident?.name || '덱코';
    el('letterTitle').textContent = own ? '내 우체통' : `${name}의 우체통`;
    el('letterBodyLabel').textContent = `${name}에게 남길 편지`;
    form.hidden = own || !connected();
    list.hidden = !own;
    el('mailLimit').hidden = !own || !connected();
    show();
    panel.scrollTop = 0;
    if (!connected()) {
      status.textContent = game.owner ? '마을에 다시 연결되면 열어 줘.' : '편지는 공유 마을에서 주고받을 수 있어.';
      return;
    }
    if (own) {
      const id = newWorldId();
      request(id, '편지를 꺼내는 중…');
      game.publish(true);
      game.send({ type: 'mail-open', id });
    } else body.focus();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (destination === null || pending || game.composing || body.readOnly || game.modal !== 'mail') return;
    if (!connected()) {
      status.textContent = '연결이 돌아오면 다시 보내 줘.';
      return;
    }
    const text = body.value.trim();
    if (!text) {
      status.textContent = '편지 내용을 적어 줘.';
      body.focus();
      return;
    }
    if (draft?.text !== text) draft = { id: newWorldId(), text };
    request(draft.id, '편지를 넣는 중…');
    game.publish(true);
    game.send({ type: 'mail-send', id: draft.id, slot: destination, text: draft.text });
  });

  const format = new Intl.DateTimeFormat('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  function receive(reply: MailResponse): void {
    if (reply.type === 'mail-unread') {
      game.unreadLetters = reply.count;
      return;
    }
    if (game.modal !== 'mail' || destination === null || !pending || pending !== reply.id) return;
    pending = '';
    window.clearTimeout(timer);
    send.disabled = false;
    body.readOnly = false;
    if (reply.type === 'mail-result') {
      status.textContent = reply.message;
      if (reply.ok) {
        body.value = '';
        form.hidden = true;
        draft = null;
        buttonEl('closeModal').focus();
      } else if (!form.hidden) body.focus();
      return;
    }
    status.textContent = reply.letters.length ? '' : '아직 도착한 편지가 없어.';
    for (const letter of reply.letters) {
      const row = document.createElement('li');
      const heading = document.createElement('header');
      const name = document.createElement('strong');
      const time = document.createElement('time');
      const text = document.createElement('p');
      name.textContent = letter.sender;
      time.dateTime = new Date(letter.sentAt).toISOString();
      time.textContent = format.format(letter.sentAt);
      text.textContent = letter.text;
      heading.append(name, time);
      if (letter.unread) {
        const fresh = document.createElement('span');
        fresh.textContent = '새 편지';
        heading.append(fresh);
      }
      row.append(heading, text);
      list.append(row);
    }
  }

  return { open, close, receive };
}
