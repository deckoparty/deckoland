import { avatarColor, SHAPE_NAMES } from '../../shared/avatar';
import { PLAYABLE_DECKOS, ROOM_PATTERN } from '../../shared/content';
import type { Game } from '../app';
import { connect, type NetHooks } from '../net';
import { canUsePasskeys } from '../passkeys';
import type { PropsPainter } from '../render/props';
import { buttonEl, canvasEl, el, inputEl } from './dom';

export function inviteCode(raw: string): string {
  const value = raw.trim();
  if (ROOM_PATTERN.test(value)) return value.toLowerCase();
  try {
    const url = new URL(value);
    const code = new URLSearchParams(url.hash.slice(1)).get('space') ?? '';
    return ROOM_PATTERN.test(code) ? code.toLowerCase() : '';
  } catch {
    return '';
  }
}

export function inviteLink(code: string): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = `space=${code}`;
  return url.href;
}

export function newRoom(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function arrival(game: Game, painter: PropsPainter, enterWorld: () => void, hooks: NetHooks) {
  const ticket = document.querySelector<HTMLDialogElement>('#arrival')!;
  const params = new URLSearchParams(location.search);
  const invited = inviteCode(new URLSearchParams(location.hash.slice(1)).get('space') ?? '');
  const options = el('arrival-avatars');
  const identity = el('arrival-identity');
  const destination = el('arrival-destination');
  const field = inputEl('arrival-name');
  const code = inputEl('arrival-code');
  const dye = inputEl('arrival-color');
  dye.oninput = () => {
    for (const option of options.querySelectorAll<HTMLInputElement>('input')) {
      const portrait = option.parentElement?.querySelector('canvas');
      if (portrait) painter.portrait(portrait, option.value, 'none', dye.value);
    }
  };
  const status = el('arrival-status');
  const resume = el('arrival-passkey');
  const resumeCode = inputEl('arrival-resume-code');
  const resumeStatus = el('arrival-resume-status');
  const resumeButton = buttonEl('arrival-resume');
  field.addEventListener('input', () => field.setCustomValidity(''));
  code.addEventListener('input', () => {
    if (!code.hasAttribute('aria-invalid')) return;
    code.removeAttribute('aria-invalid');
    status.textContent = '';
  });
  let opened = false;
  let busy = false;
  let createdRoom = '';

  function setBusy(value: boolean, message = ''): void {
    busy = value;
    for (const id of ['arrival-new', 'arrival-join', 'arrival-solo', 'arrival-back']) buttonEl(id).disabled = value;
    resumeButton.disabled = value;
    buttonEl('arrival-sign-in').disabled = value;
    buttonEl('arrival-resume-back').disabled = value;
    (resume.hidden ? status : resumeStatus).textContent = message;
  }

  function showDestinations(): void {
    identity.hidden = true;
    // Invited returning visitors can see this step without entering a name first.
    resumeButton.hidden = !invited || !canUsePasskeys();
    el('arrival-title').textContent = '마을 입장';
    destination.hidden = false;
    if (invited) code.value = invited;
    el('arrival-traveller').textContent = `${field.value.trim()} · 플레이 방식`;
    (invited ? code : buttonEl('arrival-solo')).focus();
  }

  function selected(): string {
    return ticket.querySelector<HTMLInputElement>('input[name="arrival-kind"]:checked')?.value ?? 'red';
  }

  function finish(): void {
    if (!ticket.open) return;
    setBusy(false);
    game.arriving = false;
    if (resume.hidden) (game.owner ? game.soloState : game.state).name = field.value.trim();
    game.save();
    if (invited) history.replaceState(null, '', `${location.pathname}${location.search}`);
    ticket.close();
    enterWorld();
  }

  const networkHooks: NetHooks = {
    ...hooks,
    closePanel: () => (ticket.open ? finish() : hooks.closePanel()),
    connectFailed: (message) => (ticket.open ? setBusy(false, message) : hooks.connectFailed?.(message)),
  };

  function journey(room: string, create = false): void {
    if (busy) return;
    setBusy(true, '마을에 들어가는 중…');
    game.state.kind = selected();
    game.state.color = dye.value;
    connect(game, room, field.value.trim(), networkHooks, { kind: selected(), color: dye.value, create });
  }

  let resumeFromDestination = false;
  resumeButton.onclick = () => {
    resumeFromDestination = !destination.hidden;
    destination.hidden = identity.hidden = resumeButton.hidden = true;
    resume.hidden = false;
    el('arrival-title').textContent = '내 덱코로 돌아가기';
    resumeCode.value = invited || code.value;
    resumeCode.hidden = el('arrival-resume-room').hidden = !!invited;
    resumeStatus.textContent = '';
    (invited ? buttonEl('arrival-sign-in') : resumeCode).focus();
  };
  resume.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const room = inviteCode(resumeCode.value);
    if (!room) {
      resumeStatus.textContent = '초대 링크나 마을 코드를 확인해 줘.';
      resumeCode.focus();
      return;
    }
    setBusy(true, '기기에서 패스키를 선택해 줘.');
    connect(game, room, '', networkHooks, { usePasskey: true });
  });
  buttonEl('arrival-resume-back').onclick = () => {
    resume.hidden = true;
    resumeButton.hidden = false;
    if (resumeFromDestination) showDestinations();
    else {
      identity.hidden = false;
      el('arrival-title').textContent = '첫 방문';
      resumeButton.focus();
    }
  };

  ticket.addEventListener('cancel', (event) => event.preventDefault());
  identity.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = field.value.trim();
    if (!name) {
      field.setCustomValidity('이름을 입력해 줘.');
      field.reportValidity();
      return;
    }
    field.value = name;
    showDestinations();
  });
  destination.addEventListener('submit', (event) => {
    event.preventDefault();
    const room = inviteCode(code.value);
    if (!room) {
      code.setAttribute('aria-invalid', 'true');
      setBusy(false, '초대 링크나 마을 코드를 확인해 줘.');
      code.focus();
      return;
    }
    code.removeAttribute('aria-invalid');
    journey(room);
  });
  buttonEl('arrival-back').onclick = () => {
    setBusy(false);
    code.removeAttribute('aria-invalid');
    destination.hidden = true;
    el('arrival-title').textContent = '첫 방문';
    identity.hidden = false;
    resumeButton.hidden = !canUsePasskeys();
    field.focus();
  };
  buttonEl('arrival-solo').onclick = () => {
    game.startSolo();
    game.state.kind = selected();
    game.state.color = dye.value;
    finish();
  };
  buttonEl('arrival-new').onclick = () => {
    createdRoom ||= newRoom();
    journey(createdRoom, true);
  };

  return {
    ready() {
      if (opened) return;
      opened = true;
      if ((params.has('test') && !params.has('intro')) || (!invited && game.state.name)) return;
      game.arriving = true;
      painter.arrivalLandscape(canvasEl('arrival-landscape'));
      field.value = game.state.name;
      dye.value = avatarColor(game.state.color, game.state.kind);
      for (const kind of PLAYABLE_DECKOS) {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'arrival-kind';
        radio.value = kind;
        radio.checked = kind === game.state.kind;
        const portrait = document.createElement('canvas');
        portrait.width = 120;
        portrait.height = 86;
        portrait.setAttribute('aria-hidden', 'true');
        label.append(radio, portrait, SHAPE_NAMES[kind]!);
        options.append(label);
        painter.portrait(portrait, kind, 'none', dye.value);
      }
      const first = options.querySelector<HTMLInputElement>('input');
      if (first && !options.querySelector(':checked')) first.checked = true;
      if (__BUILD_TARGET__ === 'solo') {
        buttonEl('arrival-new').hidden = true;
        el('arrival-invite').hidden = true;
      }
      resumeButton.hidden = !canUsePasskeys();
      ticket.showModal();
      if (invited && game.state.name) showDestinations();
      else field.focus();
    },
  };
}
