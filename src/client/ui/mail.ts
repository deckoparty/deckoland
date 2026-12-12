import { GIFT_ITEMS, type Gift, INBOX_LIMIT, LETTER_LENGTH, type MailResponse } from '../../shared/mail';
import type { Game } from '../app';
import { newWorldId } from '../world-library';
import { buttonEl, el } from './dom';
import { ITEM_LABEL } from './inventory';
import { houseStamp } from './map-stamps';

const format = new Intl.DateTimeFormat('ko-KR', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export function villageMail(game: Game, show: () => void, drawArt: (art: HTMLElement, item: Gift) => void) {
  const form = el<HTMLFormElement>('letterForm');
  const body = el<HTMLTextAreaElement>('letterBody');
  const status = el('letterStatus');
  const recipients = el('letterRecipient');
  const gifts = el('giftItems');
  const list = el('letterList');
  const send = buttonEl('letterSend');
  const inbox = buttonEl('mailInbox');
  const compose = buttonEl('mailCompose');
  let fromHouse: number | undefined;
  let dropbox: number | undefined;
  let slot: number | undefined;
  let gift: Gift | undefined;
  let pending = '';
  let timer = 0;
  let draft: { id: string; text: string; slot: number; gift?: Gift } | null = null;

  body.maxLength = LETTER_LENGTH;
  el('mailLimit').textContent = `최근 편지 ${INBOX_LIMIT}통을 보관해요.`;
  body.addEventListener('compositionstart', () => (game.composing = true));
  body.addEventListener('compositionend', () => (game.composing = false));
  const connected = () => game.netStatus === 'online' && game.socket?.readyState === WebSocket.OPEN;

  function busy(id = '') {
    window.clearTimeout(timer);
    pending = id;
    body.readOnly = !!id;
    for (const button of el('mailPanel').querySelectorAll('button')) button.disabled = !!id;
    if (id)
      timer = window.setTimeout(() => {
        busy();
        status.textContent = '마을의 응답이 늦어지고 있어요. 연결을 확인하고 다시 시도해 주세요.';
      }, 6000);
  }

  function close() {
    busy();
    recipients.replaceChildren();
    gifts.replaceChildren();
    list.replaceChildren();
    status.textContent = body.value = '';
    draft = null;
    gift = slot = undefined;
    game.composing = false;
  }

  function giftArt(item: Gift) {
    const icon = document.createElement('span');
    icon.className = 'quick-art';
    icon.setAttribute('aria-hidden', 'true');
    drawArt(icon, item);
    return icon;
  }

  function selection() {
    for (const button of recipients.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(Number(button.value) === slot));
    for (const button of gifts.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.value === gift));
    el('giftHint').textContent = gift
      ? `${ITEM_LABEL[gift]} 1개를 보관함에서 꺼내 보내요. 다시 누르면 빼요.`
      : '보관함에서 한 가지를 골라 1개 보낼 수 있어요.';
    const name = game.worldState?.homes.find((home) => home.slot === slot)?.name;
    send.textContent = name ? `${name}에게 ${gift ? '선물' : '편지'} 보내기` : '보내기';
    status.textContent = '';
  }

  function choices() {
    recipients.replaceChildren();
    for (const home of game.worldState?.homes ?? []) {
      if (home.slot === game.slot) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.value = String(home.slot);
      const icon = document.createElement('canvas');
      icon.width = icon.height = 96;
      icon.setAttribute('aria-hidden', 'true');
      icon.getContext('2d')?.drawImage(houseStamp(game, home.slot), 0, 0);
      const label = document.createElement('span');
      label.textContent = home.name;
      const number = document.createElement('small');
      number.textContent = `${home.slot + 1}번 집`;
      label.append(number);
      button.append(icon, label);
      button.onclick = () => {
        slot = home.slot;
        selection();
      };
      recipients.append(button);
    }
    gifts.replaceChildren();
    for (const item of Object.keys(GIFT_ITEMS) as Gift[]) {
      const count = game.state.pocket[GIFT_ITEMS[item]];
      if (!count) continue;
      const button = document.createElement('button');
      button.value = item;
      button.type = 'button';
      button.append(giftArt(item), `${ITEM_LABEL[item]} ×${count}`);
      button.onclick = () => {
        gift = gift === item ? undefined : item;
        selection();
      };
      gifts.append(button);
    }
    el('giftPicker').hidden = !gifts.childElementCount;
    selection();
  }

  function mode(read: boolean) {
    inbox.setAttribute('aria-pressed', String(read));
    compose.setAttribute('aria-pressed', String(!read));
    list.hidden = !read;
    el('mailLimit').hidden = !read || !connected();
    form.hidden = read || !connected();
    status.textContent = '';
    if (!connected()) {
      status.textContent = game.owner
        ? '마을에 다시 연결되면 열어 주세요.'
        : '편지는 공유 마을에서 주고받을 수 있어요.';
    } else if (read) {
      list.replaceChildren();
      busy(newWorldId());
      status.textContent = '편지를 꺼내는 중…';
      game.publish(true);
      game.send({ type: 'mail-open', id: pending });
    } else {
      choices();
      if (!recipients.childElementCount) {
        form.hidden = true;
        status.textContent = '아직 편지를 보낼 다른 주민이 없어요.';
      }
    }
  }
  inbox.onclick = () => mode(true);
  compose.onclick = () => mode(false);

  function open(source: number | null, index?: number) {
    close();
    fromHouse = source ?? undefined;
    dropbox = index;
    const own = source === game.slot;
    slot = own ? undefined : fromHouse;
    const name = game.worldState?.homes.find((home) => home.slot === source)?.name;
    el('letterTitle').textContent = own ? '내 우체통' : name ? `${name}의 우체통` : '우체통';
    el('mailModes').hidden = !own || !connected();
    mode(own);
    show();
    if (!form.hidden && slot !== undefined && !matchMedia('(pointer: coarse)').matches) body.focus();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (pending || game.composing || form.hidden || game.modal !== 'mail') return;
    if (slot === undefined) {
      status.textContent = '받는 주민을 골라 주세요.';
      recipients.querySelector('button')?.focus();
      return;
    }
    if (!connected()) {
      status.textContent = '연결이 돌아오면 다시 보내 주세요.';
      return;
    }
    const text = body.value.trim();
    if (!text && !gift) {
      status.textContent = '편지를 적거나 선물을 골라 주세요.';
      body.focus();
      return;
    }
    if (draft?.text !== text || draft.slot !== slot || draft.gift !== gift)
      draft = { id: newWorldId(), text, slot, gift };
    busy(draft.id);
    status.textContent = '우체통에 넣는 중…';
    game.publish(true);
    game.send({ type: 'mail-send', ...draft, fromHouse, dropbox });
  });

  function receive(reply: MailResponse) {
    if (reply.type === 'mail-unread') {
      game.unreadLetters = reply.count;
      return;
    }
    if (game.modal !== 'mail' || !pending || pending !== reply.id) return;
    busy();
    if (reply.type === 'mail-result') {
      status.textContent = reply.message;
      if (reply.ok) {
        body.value = '';
        form.hidden = true;
        draft = null;
        gift = slot = undefined;
        buttonEl('closeModal').focus();
      }
      return;
    }
    status.textContent = reply.letters.length ? '' : '아직 도착한 편지가 없어요.';
    for (const letter of reply.letters) {
      const row = document.createElement('li');
      const heading = document.createElement('header');
      const name = document.createElement('strong');
      const time = document.createElement('time');
      name.textContent = letter.sender;
      time.dateTime = new Date(letter.sentAt).toISOString();
      time.textContent = format.format(letter.sentAt);
      heading.append(name, time);
      if (letter.unread) {
        const fresh = document.createElement('span');
        fresh.textContent = '새 편지';
        heading.append(fresh);
      }
      row.append(heading);
      if (letter.text) {
        const text = document.createElement('p');
        text.textContent = letter.text;
        row.append(text);
      }
      if (letter.gift) {
        const parcel = document.createElement('div');
        parcel.className = 'letter-gift';
        parcel.append(giftArt(letter.gift), `${ITEM_LABEL[letter.gift]} 1개를 받았어요.`);
        row.append(parcel);
      }
      list.append(row);
    }
  }

  return { open, close, receive };
}
