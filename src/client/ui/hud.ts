// DOM HUD: buttons, drawer panels, chat, toasts and the throttled status readout.
import { avatarColor } from '../../shared/avatar';
import { FOCUS_MS } from '../../shared/content';
import type { Tool } from '../../shared/gardening';
import type { Game, ModalName, Profile } from '../app';
import { connect, leaveSpace, type NetHooks } from '../net';
import { canUsePasskeys } from '../passkeys';
import type { PropsPainter } from '../render/props';
import type { Sky } from '../render/weather';
import { arrival, inviteCode, inviteLink, newRoom } from './arrival';
import { buttonEl, canvasEl, el, inputEl, selectEl } from './dom';
import { Input } from './input';
import { mapClick, paintMap } from './island-map';

/** Action-button copy per spot. */
const ACTION_LABELS: Record<string, string> = {
  home: '집중 시작',
  shop: '화분 사기 · 15코인',
  plaza: '채팅 열기',
  pot: '화분 놓기',
  mail: '우체통 열기',
};

const TOOL_LABEL: Record<Tool, string> = {
  hand: '맨손',
  hoe: '괭이',
  path: '흙길',
  tree: '묘목',
  bench: '벤치',
  mat: '돗자리',
  rod: '낚싯대',
};
const WEATHER_LABEL: Record<string, string> = { clear: '맑음', rain: '비', snow: '눈' };
const clockFormat = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

export interface Hud {
  input: Input;
  /** Server events that need a DOM repaint. */
  hooks: NetHooks;
  /** Called a few times a second by the scene. */
  refresh(sky: Sky): void;
}

export function createHud(game: Game, painter: PropsPainter, focusCanvas: () => void, enterWorld: () => void): Hud {
  const dockButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-go]')];
  const toolButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  let input: Input;
  let backToMenu = false;
  let passkeyWait = 0;
  let passkeyPending = false;
  const drawer = document.querySelector<HTMLDialogElement>('#drawer')!;
  const chat = el('chat');
  const chatToggle = buttonEl('chatToggle');
  const chatInput = inputEl('chatInput');
  let displayedUnread = 0;
  function equip(tool: Tool): void {
    if (game.modal === 'bag') closePanel();
    if (game.friendChat) toggleChat();
    game.equip(tool);
    focusCanvas();
  }

  function drawBag(): void {
    const { pocket, harvest, fruit, fish } = game.state;
    for (const [id, count] of Object.entries({
      bagSaplings: pocket.saplings,
      bagBenches: pocket.benches,
      bagMats: pocket.mats,
      bagSeeds: pocket.seeds,
      bagCrops: harvest,
      bagFruit: fruit,
      bagFish: fish,
    })) {
      const value = el(id);
      if (value.textContent !== String(count)) value.textContent = String(count);
    }
  }

  function drawJoinShapes(): void {
    for (const option of document.querySelectorAll<HTMLInputElement>('[name="join-kind"]')) {
      const portrait = option.parentElement?.querySelector('canvas');
      if (portrait) painter.portrait(portrait, option.value, 'none', inputEl('joinColor').value);
    }
  }

  function drawLog(): void {
    const log = el('log');
    log.replaceChildren();
    const lines = game.owner
      ? game.roomMessages
      : [{ name: '노랑', text: '잠깐 쉴래?' }, ...game.state.messages.map((m) => ({ name: m.who, text: m.text }))];
    if (!lines.length) {
      const empty = document.createElement('p');
      empty.className = 'chat-empty';
      empty.textContent = '아직 나눈 대화가 없어.';
      log.append(empty);
    }
    for (const m of lines) {
      const p = document.createElement('p');
      const name = document.createElement('strong');
      const text = document.createElement('span');
      name.textContent = m.name || '덱코';
      text.textContent = m.text;
      p.append(name, text);
      log.append(p);
    }
    log.scrollTop = log.scrollHeight;
  }

  function closePanel(): void {
    input.clear();
    game.modal = null;
    game.draft = null;
    backToMenu = false;
    drawer.close();
    focusCanvas();
  }

  function drawPasskey(): void {
    const button = buttonEl('registerPasskey');
    const online = !!game.owner;
    const supported = canUsePasskeys();
    const saved = game.onlineSelf?.hasPasskey;
    el('profilePasskey').hidden = __BUILD_TARGET__ === 'solo';
    buttonEl('copyProfileInvite').hidden = !online || !saved;
    button.hidden = !online || !supported;
    button.disabled = passkeyPending || game.netStatus !== 'online';
    button.textContent = saved ? '패스키 바꾸기' : '패스키 등록';
    el('passkeyHelp').textContent = !online
      ? '공유 마을에서만 이어할 수 있어. 혼자 플레이한 내용은 이 브라우저에 남아.'
      : !supported
        ? '패스키를 지원하는 브라우저에서 HTTPS 주소로 열어 줘. 로컬 개발에서는 localhost를 써.'
        : saved
          ? '다른 기기에서 이 마을 초대 링크를 열고 패스키로 이어해. 새 패스키를 등록하면 이전 패스키는 쓸 수 없어.'
          : '패스키를 등록하면 다른 기기에서도 이 마을의 집과 가방을 이어 쓸 수 있어.';
  }

  function setPasskeyStatus(message: string, pending: boolean): void {
    clearTimeout(passkeyWait);
    passkeyPending = pending;
    el('passkeyStatus').textContent = message;
    if (game.modal === 'profile') drawPasskey();
  }

  function openPanel(name: ModalName): void {
    input.clear();
    game.cancelFishing();
    game.route = [];
    game.target = null;
    if (game.friendChat) toggleChat();
    backToMenu = name !== 'menu' && (backToMenu || game.modal === 'menu');
    game.modal = name;
    const title = { map: '섬 지도', bag: '가방', profile: '내 덱코' };
    drawer.setAttribute('aria-label', name in title ? title[name as keyof typeof title] : '마을 메뉴');
    buttonEl('menuBack').hidden = !backToMenu;
    for (const p of document.querySelectorAll<HTMLElement>('[data-panel]')) p.hidden = p.dataset.panel !== name;
    if (name === 'bag') drawBag();
    if (name === 'map') paintMap(canvasEl('fullMap'), game, true);
    if (name === 'style') {
      game.draft = {
        kind: game.state.kind,
        color: avatarColor(game.state.color, game.state.kind),
        accessory: game.state.accessory,
        roof: game.state.roof,
        decor: game.state.decor,
      };
      for (const k of ['kind', 'accessory', 'roof', 'decor'] as const) selectEl(k).value = game.draft[k];
      inputEl('avatarColor').value = game.draft.color;
      painter.portrait(canvasEl('portrait'), game.draft.kind, game.draft.accessory, game.draft.color);
    }
    if (name === 'profile') {
      inputEl('profileName').value = game.state.name;
      el('rename-status').textContent = '';
      if (!passkeyPending) el('passkeyStatus').textContent = '';
      inputEl('profileInvite').hidden = true;
      drawPasskey();
    }
    if (name === 'join') {
      buttonEl('joinPasskey').hidden = !canUsePasskeys();
      buttonEl('joinPasskey').disabled = game.netStatus === 'connecting';
      buttonEl('leaveSpace').hidden = game.netStatus === 'solo';
      el('joinFields').hidden = !!game.owner;
      el('joinTitle').textContent = game.owner ? '이 마을' : '함께 플레이';
      if (game.roomName) inputEl('room').value = game.roomName;
      buttonEl('createSpace').hidden = !!game.owner;
      inputEl('nickname').value = game.profileName || game.state.name || inputEl('nickname').value;
      buttonEl('copyInvite').hidden = !game.owner;
      inputEl('visibleInvite').hidden = true;
      el('joinStatus').textContent = '';
      const options = [...document.querySelectorAll<HTMLInputElement>('[name="join-kind"]')];
      const selected = options.find((option) => option.value === game.state.kind) ?? options[0];
      if (selected) selected.checked = true;
      inputEl('joinColor').value = avatarColor(game.state.color, game.state.kind);
      drawJoinShapes();
    }
    if (name === 'settings') {
      for (const k of ['weather', 'time'] as const) selectEl(`set-${k}`).value = game.state[k];
      inputEl('lowMotion').checked = game.state.lowMotion;
    }
    if (!drawer.open) drawer.showModal();
    buttonEl('closeModal').focus();
  }

  function syncUnread(): void {
    if (displayedUnread === game.queued) return;
    displayedUnread = game.queued;
    const unread = el('unread');
    unread.hidden = displayedUnread === 0;
    unread.textContent = displayedUnread > 99 ? '99+' : String(displayedUnread);
    if (displayedUnread) chatToggle.setAttribute('aria-label', `채팅, 읽지 않은 메시지 ${displayedUnread}개`);
    else chatToggle.removeAttribute('aria-label');
  }

  function fitChat(): void {
    const viewport = window.visualViewport;
    // The keyboard can shrink the visible area without changing the game's layout viewport.
    if (game.friendChat && viewport?.scale === 1) {
      chat.style.setProperty('--chat-viewport-height', `${viewport.height}px`);
    } else chat.style.removeProperty('--chat-viewport-height');
  }

  function syncChat(compose = false): void {
    const hidden = !game.friendChat;
    if (chat.hidden === hidden) return;
    chat.hidden = hidden;
    chatToggle.setAttribute('aria-expanded', String(game.friendChat));
    el('chatStatus').textContent = '';
    syncUnread();
    fitChat();
    if (game.friendChat) {
      input.clear();
      game.route = [];
      game.target = null;
      drawLog();
      (compose ? chatInput : buttonEl('chatClose')).focus({ preventScroll: true });
    } else {
      game.composing = false;
      focusCanvas();
    }
  }

  const act = (): void => {
    const wasIndoors = game.indoors;
    game.act();
    syncChat();
    if (wasIndoors) focusCanvas();
  };
  function toggleChat(compose = false): void {
    game.toggleChat();
    syncChat(compose);
  }
  const openChat = (): void => {
    if (game.friendChat) chatInput.focus({ preventScroll: true });
    else toggleChat(true);
  };

  input = new Input(game, { act, equip, openPanel, closePanel, toggleChat, openChat });
  window.visualViewport?.addEventListener('resize', fitChat);
  drawer.addEventListener('cancel', (e) => {
    e.preventDefault();
    closePanel();
  });
  const hooks: NetHooks = {
    drawLog,
    closePanel: () => {
      if (drawer.open) closePanel();
    },
    entered: enterWorld,
    connectFailed: (message) => {
      buttonEl('joinPasskey').disabled = false;
      el('joinStatus').textContent = message;
    },
    profileChanged: (message, ok) => {
      if (game.modal !== 'profile') return;
      if (ok) inputEl('profileName').value = game.state.name;
      el('rename-status').textContent = message;
    },
    passkeyStatus: setPasskeyStatus,
  };
  const start = arrival(game, painter, enterWorld, hooks);
  function joinKind() {
    return document.querySelector<HTMLInputElement>('[name="join-kind"]:checked')?.value;
  }

  // ---- actions ----
  buttonEl('wave').onclick = () => {
    if (!game.owner || game.indoors || Date.now() - game.lastWave < 1200) return;
    if (game.locationAction('wave')) {
      game.lastWave = Date.now();
      game.waveEnds = game.t + 2;
      game.sound.beep(490, 0.06);
    }
  };
  for (const b of dockButtons)
    b.addEventListener('click', () => {
      closePanel();
      game.go(game.places[b.dataset.go!]!);
    });
  for (const b of toolButtons) b.addEventListener('click', () => equip(b.dataset.tool as Tool));
  buttonEl('bagButton').onclick = () => openPanel('bag');
  buttonEl('mapButton').onclick = () => openPanel('map');
  canvasEl('fullMap').onclick = (e) => {
    const goal = mapClick(canvasEl('fullMap'), e);
    if (!game.isClear(goal.x, goal.y)) return;
    closePanel();
    game.go(goal);
  };
  inputEl('joinColor').oninput = drawJoinShapes;
  buttonEl('menuToggle').onclick = () => openPanel('menu');
  buttonEl('menuBack').onclick = () => openPanel('menu');
  buttonEl('focus').onclick = act;
  buttonEl('go').onclick = act;
  buttonEl('wardrobe').onclick = () => openPanel('style');
  buttonEl('settings').onclick = () => openPanel('settings');
  buttonEl('net').onclick = () => openPanel('join');
  buttonEl('closeModal').onclick = closePanel;
  chatToggle.onclick = () => toggleChat(true);
  buttonEl('chatClose').onclick = () => toggleChat();

  for (const k of ['kind', 'accessory', 'roof', 'decor'] as const) {
    selectEl(k).onchange = () => {
      if (!game.draft) return;
      game.draft[k] = selectEl(k).value;
      painter.portrait(canvasEl('portrait'), game.draft.kind, game.draft.accessory, game.draft.color);
    };
  }
  inputEl('avatarColor').oninput = () => {
    if (!game.draft) return;
    game.draft.color = inputEl('avatarColor').value;
    painter.portrait(canvasEl('portrait'), game.draft.kind, game.draft.accessory, game.draft.color);
  };
  buttonEl('saveStyle').onclick = () => {
    if (!game.draft) return;
    if (game.owner) {
      game.locationAction('style', { ...game.draft });
      return;
    }
    Object.assign(game.state, game.draft);
    game.save();
    closePanel();
    game.notice('덱코와 집 외관을 꾸몄어.');
  };
  buttonEl('myDecko').onclick = () => openPanel('profile');
  const nameInput = inputEl('profileName');
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
  });
  el('renameForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = nameInput.value.normalize('NFC').trim();
    if (!name) {
      nameInput.setCustomValidity('이름을 입력해 줘.');
      nameInput.reportValidity();
      return;
    }
    if (game.netStatus !== 'solo') {
      if (!game.locationAction('rename', { name }))
        el('rename-status').textContent = '지금은 저장할 수 없어. 잠시 뒤 다시 시도해 줘.';
      return;
    }
    game.state.name = name;
    game.save();
    el('rename-status').textContent = '이름을 바꿨어.';
  });
  buttonEl('registerPasskey').onclick = () => {
    if (passkeyPending || !game.owner || game.socket?.readyState !== WebSocket.OPEN) return;
    setPasskeyStatus('패스키를 준비하고 있어…', true);
    game.send({ type: 'passkey-start', mode: 'register' });
    passkeyWait = window.setTimeout(() => setPasskeyStatus('마을에서 응답이 없어. 다시 시도해 줘.', false), 9_000);
  };
  for (const k of ['weather', 'time'] as const) {
    selectEl(`set-${k}`).onchange = () => {
      const value = selectEl(`set-${k}`).value;
      if (k === 'weather') game.state.weather = value as Profile['weather'];
      else game.state.time = value as Profile['time'];
      game.save();
    };
  }
  inputEl('lowMotion').onchange = () => {
    game.state.lowMotion = inputEl('lowMotion').checked;
    game.save();
  };
  buttonEl('sound').onclick = () => {
    try {
      const on = game.sound.toggle();
      buttonEl('sound').textContent = on ? '소리 켬' : '소리 끔';
      buttonEl('sound').setAttribute('aria-pressed', String(on));
    } catch {
      game.notice('이 브라우저에서는 효과음을 켤 수 없어.');
    }
  };

  // ---- chat ----
  chatInput.addEventListener('compositionstart', () => (game.composing = true));
  chatInput.addEventListener('compositionend', () => (game.composing = false));
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.isComposing || game.composing || e.keyCode === 229 || e.repeat)) e.preventDefault();
  });
  el('chatForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = chatInput.value.trim();
    if (!text || !game.friendChat || game.composing || game.indoors) return;
    if (game.netStatus !== 'solo') {
      if (!game.owner || game.socket?.readyState !== 1) {
        el('chatStatus').textContent = '연결이 돌아오면 다시 보내 줘.';
        return;
      }
      el('chatStatus').textContent = '';
      game.send({ type: 'chat', text });
    } else {
      game.state.messages.push({ who: '나', text }, { who: '노랑', text: '좋아, 광장에서 쉬었다 가자!' });
      game.state.messages = game.state.messages.slice(-14);
      game.save();
      drawLog();
    }
    chatInput.value = '';
    chatInput.focus({ preventScroll: true });
  });

  // ---- shared space ----
  el('joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const room = inviteCode(inputEl('room').value);
    const name = inputEl('nickname').value.trim();
    if (room && name) connect(game, room, name, hooks, { kind: joinKind(), color: inputEl('joinColor').value });
    else el('joinStatus').textContent = '이름과 마을 코드를 확인해 줘.';
  });
  buttonEl('createSpace').onclick = () => {
    const name = inputEl('nickname').value.trim();
    if (!name) return inputEl('nickname').focus();
    const room = newRoom();
    inputEl('room').value = room;
    connect(game, room, name, hooks, { kind: joinKind(), color: inputEl('joinColor').value, create: true });
  };
  buttonEl('joinPasskey').onclick = () => {
    const room = inviteCode(inputEl('room').value);
    if (!room) {
      el('joinStatus').textContent = '초대 링크나 마을 코드를 확인해 줘.';
      inputEl('room').focus();
      return;
    }
    buttonEl('joinPasskey').disabled = true;
    el('joinStatus').textContent = '기기에서 패스키를 선택해 줘.';
    connect(game, room, '', hooks, { usePasskey: true });
  };
  async function copyInvite(statusId: string, fallbackId: string): Promise<void> {
    if (!game.owner) return;
    const link = inviteLink(game.activeRoom);
    try {
      await navigator.clipboard.writeText(link);
      el(statusId).textContent = '초대 링크를 복사했어.';
    } catch {
      const field = inputEl(fallbackId);
      field.hidden = false;
      field.value = link;
      field.focus();
      field.select();
    }
  }
  buttonEl('copyInvite').onclick = () => void copyInvite('joinStatus', 'visibleInvite');
  buttonEl('copyProfileInvite').onclick = () => void copyInvite('passkeyStatus', 'profileInvite');
  buttonEl('leaveSpace').onclick = () => leaveSpace(game, hooks);
  window.addEventListener('focus', () => {
    if (game.owner) game.send({ type: 'sync' });
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game.owner) game.send({ type: 'sync' });
    if (document.hidden) input.clear();
  });

  // ---- throttled readout ----
  function refresh(sky: Sky): void {
    start.ready();
    syncChat();
    const near = game.near();
    if (game.friendChat && game.netStatus === 'online' && el('chatStatus').textContent) {
      el('chatStatus').textContent = '';
    }
    const msLeft = game.state.start
      ? Math.max(0, (game.onlineSelf?.busyUntil ?? game.state.start + FOCUS_MS) - game.worldNow())
      : 0;
    el('wallet').textContent = String(game.state.coins);
    const district = game.p.y < 0 ? '북쪽 숲' : game.p.y > 970 ? '남쪽 해안' : game.p.x < 0 ? '과수원' : '강변';
    el('where').textContent = game.places[near ?? '']?.label ?? district;
    el('weatherLabel').textContent = WEATHER_LABEL[sky.weather] ?? '맑음';
    el('clock').textContent = clockFormat.format(new Date());

    const land = !game.indoors ? game.landHint() : null;
    const line = game.state.fishing;
    const now = game.worldNow();
    const bite = line && now >= line.biteAt && now <= line.until;
    const hook =
      game.tool !== 'rod'
        ? ''
        : line
          ? bite
            ? '입질! 낚아채기'
            : now > line.until
              ? '낚싯줄 거두기'
              : '입질 기다리는 중'
          : game.fishTarget()
            ? '낚싯대 던지기'
            : '';
    const label = land?.label ?? (game.tool === 'rod' ? hook : game.tool === 'hand' ? ACTION_LABELS[near ?? ''] : '');
    el('actionLabel').textContent = label ?? '';
    el('actionKey').textContent = input.padConnected ? 'A' : 'E';
    buttonEl('go').classList.toggle('bite', !!bite);
    buttonEl('go').hidden = !label || game.indoors || game.friendChat;
    el('equipped').textContent = TOOL_LABEL[game.tool];
    for (const b of toolButtons) b.setAttribute('aria-pressed', String(b.dataset.tool === game.tool));
    paintMap(canvasEl('miniMap'), game, false);
    if (game.modal === 'map') paintMap(canvasEl('fullMap'), game, true);
    if (game.modal === 'bag') drawBag();

    buttonEl('wave').hidden =
      !game.owner ||
      game.indoors ||
      game.friendChat ||
      ![...game.peers.values()].some(
        (m) => !m.busy && Number.isFinite(m.x) && Math.hypot(game.p.x - (m.x ?? 0), game.p.y - (m.y ?? 0)) < 132,
      );
    const count = el('spaceCount');
    count.hidden = !game.owner;
    count.textContent = game.owner ? `${game.peers.size + 1}명` : '';
    syncUnread();
    if (!game.spaceEvents.some((e) => e.expires > Date.now())) el('spaceEvent').hidden = true;

    el('focusRoom').hidden = !game.indoors;
    el('stage').classList.toggle('in-focus', game.indoors);
    const status = game.autoWorking ? '일하는 중' : '집중 중';
    if (el('focusStatus').textContent !== status) {
      el('focusStatus').textContent = status;
      buttonEl('focus').textContent = game.autoWorking ? '밖으로 나가기' : '집중 마치기';
    }
    el('timer').hidden = game.autoWorking;
    el('focusProgress').hidden = game.autoWorking;
    if (game.state.start) {
      const seconds = Math.ceil(msLeft / 1000);
      el('timer').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      (el('focusProgress') as HTMLProgressElement).value = (FOCUS_MS - msLeft) / FOCUS_MS;
    }
    for (const b of dockButtons) b.disabled = game.indoors;
    if (game.toastUntil && Date.now() > game.toastUntil) {
      el('note').textContent = '';
      game.toastUntil = 0;
    }
  }

  return { input, hooks, refresh };
}
