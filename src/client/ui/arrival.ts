import type { AccountState } from '../../shared/account';
import { avatarColor, SHAPE_NAMES } from '../../shared/avatar';
import { PLAYABLE_DECKOS, ROOM_PATTERN, WORLD_TITLE_MAX_LENGTH } from '../../shared/content';
import { GAME_ORIGIN } from '../../shared/mobile';
import { googleSignIn, offlineAccount, readAccount } from '../account';
import type { Game } from '../app';
import { isIosApp } from '../mobile';
import { connect, type NetHooks } from '../net';
import { canUsePasskeys } from '../passkeys';
import type { PropsPainter } from '../render/props';
import { type Identity, LEGACY_SOLO, newWorldId } from '../world-library';
import { deckoColor } from './decko-color';
import { buttonEl, el, inputEl } from './dom';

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
  const url = new URL(isIosApp ? GAME_ORIGIN : location.href);
  url.search = '';
  url.hash = `space=${code}`;
  return url.href;
}

type Task = { mode: 'solo' | 'shared' } | { mode: 'join'; room: string };

export function arrival(game: Game, painter: PropsPainter, enterWorld: () => void, hooks: NetHooks) {
  const ticket = document.querySelector<HTMLDialogElement>('#arrival')!;
  const params = new URLSearchParams(location.search);
  const library = el('arrival-library');
  const form = el('arrival-identity');
  const passkey = el('arrival-passkey');
  const passkeyCode = inputEl('arrival-resume-code');
  const options = el('arrival-avatars');
  const heading = el('arrival-title');
  const name = inputEl('arrival-name');
  const title = inputEl('world-name');
  const code = inputEl('arrival-code');
  const dye = deckoColor(el('arrival-color'), repaint);
  const status = el('arrival-status');
  const crossing = el('crossing');
  const content = ticket.querySelector<HTMLElement>('.arrival-content')!;
  let disabledControls: Array<HTMLInputElement | HTMLButtonElement> = [];
  let ready = false;
  let busy = false;
  let arriveByBoat = false;
  let task: Task | null = null;
  let retryFocus: HTMLElement | null = null;
  let account: AccountState = offlineAccount;
  let accountRequest = 0;
  let arrivingInvite: string | undefined;
  let pendingAccount: Promise<void> | null = null;

  function repaint(): void {
    for (const option of options.querySelectorAll<HTMLInputElement>('input')) {
      const portrait = option.parentElement?.querySelector('canvas');
      if (portrait) painter.portrait(portrait, option.value, 'none', dye.value);
    }
  }

  function setBusy(value: boolean, message = ''): void {
    busy = value;
    if (value) {
      disabledControls = [
        ...ticket.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input:not(:disabled), button:not(:disabled)'),
      ];
      for (const control of disabledControls) control.disabled = true;
    } else {
      for (const control of disabledControls) control.disabled = false;
      disabledControls = [];
      crossing.hidden = true;
      content.inert = false;
    }
    (passkey.hidden ? status : el('arrival-resume-status')).textContent = message;
  }

  function finish(): void {
    if (!ticket.open) return;
    task = null;
    setBusy(false);
    game.arriving = false;
    if (location.hash.startsWith('#space=')) history.replaceState(null, '', `${location.pathname}${location.search}`);
    code.value = '';
    ticket.close();
    enterWorld();
  }

  const networkHooks: NetHooks = {
    ...hooks,
    closePanel: () => (ticket.open ? finish() : hooks.closePanel()),
    connectFailed: (message) => {
      if (!ticket.open) return;
      setBusy(false, message);
      retryFocus?.focus();
    },
  };

  function join(
    room: string,
    identity: Pick<Identity, 'name'> & Partial<Identity>,
    title?: string,
    useAccount = false,
    accountResume = false,
  ): void {
    retryFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el('crossing-destination').textContent = title || game.library.shared(room)?.title || '덱코랜드';
    setBusy(true);
    content.inert = true;
    crossing.hidden = false;
    connect(game, room, identity.name, networkHooks, { ...identity, title, arriveByBoat, useAccount, accountResume });
  }

  function drawLibrary(): void {
    const soloWorlds = game.library.entries().some((entry) => entry.mode === 'solo');
    el('worlds-solo-section').hidden = __BUILD_TARGET__ === 'web' && !soloWorlds;
    buttonEl('arrival-solo').hidden = __BUILD_TARGET__ === 'web';
    buttonEl('arrival-new').hidden = __BUILD_TARGET__ === 'solo';
    el('worlds-solo-title').hidden = !soloWorlds;
    el('worlds-shared-title').hidden = !game.library.entries().some((entry) => entry.mode === 'shared');
    for (const mode of ['solo', 'shared'] as const) {
      const entries = el(`worlds-${mode}`);
      const worlds = game.library.entries().filter((entry) => entry.mode === mode);
      entries.hidden = !worlds.length;
      entries.replaceChildren();
      for (const entry of worlds) {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.className = 'world-row';
        const label = document.createElement('strong');
        label.textContent = entry.title;
        button.append(label);
        if (entry.mode === 'shared') {
          const role = document.createElement('span');
          role.textContent =
            entry.founder === undefined ? '저장된 월드' : entry.founder ? '내가 만든 월드' : '참가한 월드';
          button.append(role);
          button.onclick = () => {
            if (entry.token) join(entry.id, { name: entry.name });
            else showPasskey(entry.id, button);
          };
        } else {
          button.onclick = () => {
            const saved = game.openSolo(entry.id, entry.title);
            finish();
            if (!saved) game.notice('이 브라우저에 월드를 저장하지 못했어요.');
          };
        }
        li.append(button);
        entries.append(li);
      }
    }
  }

  function drawAccount(): void {
    el('world-account').hidden = !account.available;
    buttonEl('arrival-resume').textContent = account.available ? '예전에 등록한 패스키로 복구' : '패스키로 이어하기';
    buttonEl('account-sign-in').hidden = account.signedIn;
    buttonEl('account-sign-out').hidden = !account.signedIn;
    el('account-help').textContent = !account.signedIn
      ? '다른 기기에서도 같은 마을을 이어갈 수 있어요.'
      : !account.worlds.length
        ? '새 마을을 만들거나, 기존 마을의 ‘내 덱코’에서 Google 계정을 연결해 보세요.'
        : '';
    const list = el('worlds-account');
    list.hidden = !account.worlds.length;
    list.replaceChildren();
    for (const entry of account.worlds) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'world-row';
      const label = document.createElement('strong');
      label.textContent = entry.title;
      const role = document.createElement('span');
      role.textContent = entry.founder ? '내가 만든 마을' : '참가한 마을';
      button.append(label, role);
      button.onclick = () => join(entry.id, { name: entry.name }, undefined, true, true);
      li.append(button);
      list.append(li);
    }
  }

  async function refreshAccount(): Promise<void> {
    const current = ++accountRequest;
    const latest = await readAccount();
    if (current !== accountRequest) return;
    account = latest;
    game.accountAvailable = account.available;
    game.accountSignedIn = account.signedIn;
    if (!busy && !library.hidden) drawAccount();
  }

  function enterInvite(room: string): boolean {
    const entry = account.worlds.find((world) => world.id === room);
    if (!entry) return false;
    join(room, { name: entry.name }, undefined, true, true);
    return true;
  }

  buttonEl('account-sign-in').onclick = () => googleSignIn(inviteCode(code.value));
  buttonEl('account-sign-out').onclick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('logout');
      await refreshAccount();
      setBusy(false);
      drawAccount();
      buttonEl('account-sign-in').focus();
    } catch {
      setBusy(false, '로그아웃하지 못했어요. 다시 시도해 주세요.');
    }
  };

  function showLibrary(focus?: HTMLElement): void {
    arriveByBoat = false;
    task = null;
    game.arriving = true;
    heading.textContent = '내 월드';
    form.hidden = true;
    passkey.hidden = true;
    library.hidden = false;
    buttonEl('arrival-resume').hidden = !canUsePasskeys();
    drawLibrary();
    setBusy(false);
    if (!ticket.open) ticket.showModal();
    if (__BUILD_TARGET__ === 'web') pendingAccount = refreshAccount();
    (focus && !focus.hidden
      ? focus
      : (library.querySelector<HTMLButtonElement>('.world-row') ??
        buttonEl(__BUILD_TARGET__ === 'solo' ? 'arrival-solo' : 'arrival-new'))
    ).focus();
  }

  function configure(next: Task): void {
    if (next.mode === 'shared' && account.available && !account.signedIn) {
      googleSignIn();
      return;
    }
    task = next;
    const identity = game.library.identity;
    library.hidden = true;
    form.hidden = false;
    heading.textContent =
      next.mode === 'join'
        ? '마을에 방문하기'
        : isIosApp && next.mode === 'solo'
          ? '혼자 마을 만들기'
          : '내 마을 만들기';
    buttonEl('world-submit').textContent = next.mode === 'join' ? '주민으로 참가' : '마을 만들기';
    el('world-title-field').hidden = next.mode === 'join';
    title.disabled = next.mode === 'join';
    title.required = next.mode !== 'join';
    title.value = '';
    name.value = identity?.name ?? '';
    name.setCustomValidity('');
    dye.reset(avatarColor(identity?.color, identity?.kind ?? 'red'));
    const radios = [...options.querySelectorAll<HTMLInputElement>('input')];
    (radios.find((option) => option.value === identity?.kind) ?? radios[0])!.checked = true;
    repaint();
    status.textContent = '';
    (next.mode === 'join' ? name : title).focus();
  }

  let passkeyReturn: HTMLElement | undefined;
  function showPasskey(room = '', trigger?: HTMLElement): void {
    if (!canUsePasskeys()) {
      status.textContent = '패스키를 지원하는 브라우저에서 이 월드를 열어 주세요.';
      return;
    }
    passkeyReturn = trigger;
    library.hidden = true;
    passkey.hidden = false;
    heading.textContent = '내 덱코로 돌아가기';
    passkeyCode.hidden = el('arrival-resume-room').hidden = !!room;
    passkeyCode.value = room || code.value;
    setBusy(false);
    (room ? buttonEl('arrival-sign-in') : passkeyCode).focus();
  }

  buttonEl('arrival-resume').onclick = () => showPasskey(inviteCode(code.value), buttonEl('arrival-resume'));
  buttonEl('arrival-resume-back').onclick = () =>
    showLibrary(passkeyReturn?.classList.contains('world-row') ? undefined : passkeyReturn);
  passkey.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const room = inviteCode(passkeyCode.value);
    if (!room) {
      el('arrival-resume-status').textContent = '초대 링크나 마을 코드를 확인해 주세요.';
      passkeyCode.focus();
      return;
    }
    retryFocus = buttonEl('arrival-sign-in');
    setBusy(true, '기기에서 패스키를 선택해 주세요.');
    connect(game, room, '', networkHooks, { usePasskey: true, arriveByBoat });
  });

  ticket.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!busy && !passkey.hidden) buttonEl('arrival-resume-back').click();
    else if (!busy && task) buttonEl('arrival-back').click();
  });
  name.addEventListener('input', () => name.setCustomValidity(''));
  title.addEventListener('input', () => title.setCustomValidity(''));
  code.addEventListener('input', () => {
    code.removeAttribute('aria-invalid');
    status.textContent = '';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!task || busy) return;
    const player = name.value.trim();
    const worldName = title.value.trim();
    if (!player) {
      name.setCustomValidity('이름을 입력해 주세요.');
      return name.reportValidity();
    }
    if (task.mode !== 'join' && !worldName) {
      title.setCustomValidity('마을 이름을 입력해 주세요.');
      return title.reportValidity();
    }
    const kind = ticket.querySelector<HTMLInputElement>('input[name="arrival-kind"]:checked')?.value ?? 'red';
    const identity = { name: player, kind, color: dye.value };
    game.library.rememberIdentity(identity);
    if (task.mode === 'solo') {
      const saved = game.openSolo(newWorldId(), worldName, identity);
      finish();
      if (!saved) game.notice('이 브라우저에 월드를 저장하지 못했어요.');
    } else if (task.mode === 'shared') join(newWorldId(), identity, worldName, account.signedIn);
    else if (task.mode === 'join') join(task.room, identity, undefined, account.signedIn);
  });
  el('arrival-invite').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || __BUILD_TARGET__ === 'solo') return;
    await pendingAccount;
    if (busy || library.hidden || !ticket.open) return;
    const room = inviteCode(code.value);
    if (!room) {
      code.setAttribute('aria-invalid', 'true');
      status.textContent = '초대 링크나 마을 코드를 확인해 주세요.';
      code.focus();
      return;
    }
    if (enterInvite(room)) return;
    const saved = game.library.shared(room);
    if (saved?.token) join(room, { name: saved.name });
    else if (saved) showPasskey(room, buttonEl('arrival-join'));
    else configure({ mode: 'join', room });
  });
  buttonEl('arrival-solo').onclick = () => configure({ mode: 'solo' });
  buttonEl('arrival-new').onclick = async () => {
    await pendingAccount;
    if (!busy && !library.hidden && ticket.open) configure({ mode: 'shared' });
  };
  buttonEl('arrival-back').onclick = () =>
    showLibrary(task?.mode === 'join' ? code : buttonEl(task?.mode === 'solo' ? 'arrival-solo' : 'arrival-new'));

  return {
    show: showLibrary,
    offerInvite(room: string) {
      arrivingInvite = room;
      if (ready && !busy) {
        code.value = room;
        showLibrary(buttonEl('arrival-join'));
      }
    },
    visit(room: string) {
      showLibrary();
      arriveByBoat = true;
      if (enterInvite(room)) return;
      const saved = game.library.shared(room);
      if (saved?.token) join(room, { name: saved.name });
      else if (saved) showPasskey(room);
      else if (game.library.identity) join(room, game.library.identity, undefined, account.signedIn);
      else configure({ mode: 'join', room });
    },
    ready() {
      if (ready) return;
      ready = true;
      title.maxLength = WORLD_TITLE_MAX_LENGTH;
      if (isIosApp) {
        buttonEl('arrival-solo').textContent = '혼자 마을 만들기';
        buttonEl('arrival-solo').classList.remove('green');
        buttonEl('arrival-new').textContent = '공유 마을 만들기';
      }
      for (const kind of PLAYABLE_DECKOS) {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'arrival-kind';
        radio.value = kind;
        const portrait = document.createElement('canvas');
        portrait.width = 120;
        portrait.height = 86;
        portrait.setAttribute('aria-hidden', 'true');
        label.append(radio, portrait, SHAPE_NAMES[kind]!);
        options.append(label);
      }
      if (__BUILD_TARGET__ === 'solo') el('worlds-shared-section').hidden = true;
      const invited = arrivingInvite ?? (__BUILD_TARGET__ === 'web' ? inviteCode(location.href) : '');
      if (params.has('test') && !params.has('intro') && !invited) {
        const position = game.p;
        game.openSolo(LEGACY_SOLO, '내 첫 마을');
        if (!game.state.start && !game.layout.recipe) game.p = position;
        return;
      }
      if (invited) code.value = invited;
      showLibrary(invited ? buttonEl('arrival-join') : undefined);
      if (params.has('login')) {
        status.textContent = 'Google 로그인에 실패했어요. 다시 시도해 주세요.';
        history.replaceState(null, '', location.pathname + location.hash);
      }
    },
  };
}
