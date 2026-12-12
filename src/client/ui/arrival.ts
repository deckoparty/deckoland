import type { AccountState, AccountWorld, SoloWorld } from '../../shared/account';
import { avatarColor, SHAPE_NAMES } from '../../shared/avatar';
import type { Carry } from '../../shared/carry';
import { PLAYABLE_DECKOS, ROOM_PATTERN, WORLD_TITLE_MAX_LENGTH } from '../../shared/content';
import { viewGrowth } from '../../shared/growth';
import { DEFAULT_HOME_STYLE, HOME_STYLES, type HomeStyle, readHomeStyle } from '../../shared/house-style';
import { CURRENT_ISLAND_VERSION, type MapRecipe } from '../../shared/map-recipe';
import { GAME_ORIGIN } from '../../shared/mobile';
import { TERRAIN_PRESETS } from '../../shared/terrain-presets';
import { googleSignIn, readAccount } from '../account';
import type { Game } from '../app';
import { ACCOUNT_CHANGED, loadCloud } from '../cloud-slot';
import { APP_MODE } from '../desktop';
import { isIosApp } from '../mobile';
import { connect, type NetHooks, type VillageConversion } from '../net';
import { canUsePasskeys } from '../passkeys';
import { houseRoof, paintAHouse, paintAHouseShadow, ROOFS } from '../render/a-house';
import type { PropsPainter } from '../render/props';
import { type Identity, LEGACY_SOLO, newWorldId, type SavedWorld } from '../world-library';
import { deckoColor } from './decko-color';
import { buttonEl, canvasEl, el, inputEl } from './dom';
import { emailForm } from './email-form';
import { paintTerrainPreview } from './terrain-preview';
import { mountTitleArt } from './title-art';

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

type LibraryPage = 'picker' | 'invite' | 'login';
type Task = { mode: 'solo' | 'shared' } | { mode: 'join'; room: string };

export function arrival(
  game: Game,
  painter: PropsPainter,
  enterWorld: () => void,
  hooks: NetHooks,
  confirmGoogleLink: () => void,
) {
  const ticket = document.querySelector<HTMLDialogElement>('#arrival')!;
  const params = new URLSearchParams(location.search);
  const library = el('arrival-library');
  const picker = el('village-picker');
  const back = buttonEl('arrival-title-back');
  const login = buttonEl('library-login');
  let page: LibraryPage = 'picker';
  let loginFrom: 'picker' | 'invite' | 'title' = 'picker';
  let titleReturn = buttonEl('title-start');
  const form = el('arrival-identity') as HTMLFormElement;
  // The handler validates the context-specific set of visible fields.
  form.noValidate = true;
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
  let account: AccountState = game.account;
  let accountRequest = 0;
  let arrivingInvite: string | undefined;
  let pendingAccount: Promise<void> | null = null;
  let linkRoom: string | undefined;
  // First-time solo setup splits the Decko and village choices into two steps.
  let firstRun = false;
  let terrainsDrawn = false;
  const houseChoices = el('starter-house-choices');
  let villageStep = false;
  let previewSeed = '';
  const viewport = window.visualViewport;
  const ACCESSORY_NAMES: Array<[string, string]> = [
    ['none', '없음'],
    ['leaf', '새싹'],
    ['flower', '꽃'],
    ['glasses', '안경'],
  ];

  function accessory(): string {
    return ticket.querySelector<HTMLInputElement>('input[name="arrival-accessory"]:checked')?.value ?? 'none';
  }

  function repaint(): void {
    for (const option of options.querySelectorAll<HTMLInputElement>('input')) {
      const portrait = option.parentElement?.querySelector('canvas');
      if (portrait) painter.portrait(portrait, option.value, 'none', dye.value);
    }
    // The big preview shows exactly what will walk around the village.
    const kind = options.querySelector<HTMLInputElement>('input:checked')?.value ?? 'red';
    painter.portrait(canvasEl('sp-hero'), kind, accessory(), dye.value);
    if (!villageStep) el('setup-caption').textContent = name.value.trim() || '처음 만난 덱코';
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
    email.reset();
    code.value = '';
    code.removeAttribute('aria-invalid');
    ticket.close();
    ticket.classList.remove('setup');
    delete ticket.dataset.setupStep;
    hideTitle();
    enterWorld();
    const shouldConfirm = linkRoom && game.activeRoom === linkRoom;
    linkRoom = undefined;
    if (shouldConfirm) confirmGoogleLink();
  }

  const networkHooks: NetHooks = {
    ...hooks,
    closePanel: () => (ticket.open ? finish() : hooks.closePanel()),
    connectFailed: (message) => {
      if (!ticket.open) return;
      setBusy(false, message);
      retryFocus?.focus();
      (passkey.hidden ? status : el('arrival-resume-status')).scrollIntoView({ block: 'nearest' });
    },
  };

  function join(
    room: string,
    identity: Pick<Identity, 'name'> & Partial<Identity> & { homeStyle?: HomeStyle },
    title?: string,
    useAccount = false,
    accountResume = false,
    conversion?: VillageConversion,
  ): void {
    if (__IOS_SOLO__) return;
    retryFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el('crossing-destination').textContent =
      title || account.worlds.find(({ id }) => id === room)?.title || game.library.shared(room)?.title || '덱코랜드';
    setBusy(true);
    content.inert = true;
    crossing.hidden = false;
    connect(game, room, identity.name, networkHooks, {
      ...identity,
      title,
      arriveByBoat,
      useAccount,
      accountResume,
      conversion,
    });
  }

  function reportReadFailure(creating = false): void {
    if (!ticket.open) showLibrary();
    status.textContent = creating
      ? '새 마을을 만들 수 없어요. 이 기기의 저장 권한을 확인해 주세요.'
      : '이 마을의 저장을 읽을 수 없어요. 원본은 바꾸지 않았어요. 저장 권한과 게임 버전을 확인해 주세요.';
    status.tabIndex = -1;
    status.focus();
  }

  function resumeSolo(entry: SavedWorld): void {
    code.removeAttribute('aria-invalid');
    if (!game.openSolo(entry.id, entry.title)) reportReadFailure();
    else if (ticket.open) finish();
    else enterNow();
  }

  async function resumeCloud(id: string) {
    if (busy || !account.scope) return;
    const scope = account.scope;
    setBusy(true, '마을을 불러오는 중…');
    try {
      const initial = await loadCloud(scope, id);
      if (!game.openSolo(id, initial.title, undefined, undefined, { scope, initial })) throw new Error('read');
      finish();
    } catch (error) {
      setBusy(
        false,
        error instanceof Error && error.message === ACCOUNT_CHANGED
          ? ACCOUNT_CHANGED
          : '계정에서 마을을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
      );
      status.scrollIntoView({ block: 'nearest' });
    }
  }

  function drawLibrary(): void {
    const libraryEntries = game.library.entries().filter((entry) => !__IOS_SOLO__ || entry.mode === 'solo');
    // The app keeps one village of your own: once there is one, there is nothing more to create.
    const hasOwn = APP_MODE && libraryEntries.some((entry) => entry.mode === 'solo' || entry.founder === true);
    buttonEl('arrival-solo').hidden = __BUILD_TARGET__ === 'web' || hasOwn;
    buttonEl('arrival-new').hidden = __BUILD_TARGET__ === 'solo' || hasOwn;
    buttonEl('open-invite').hidden = __BUILD_TARGET__ === 'solo';
    for (const mode of ['solo', 'shared'] as const) {
      const entries = el(`worlds-${mode}`);
      const worlds = libraryEntries.filter((entry) => entry.mode === mode);
      el(`worlds-${mode}-section`).hidden = entries.hidden = !worlds.length;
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
            entry.founder === undefined ? '저장된 마을' : entry.founder ? '내가 만든 마을' : '참가한 마을';
          role.append(` · ${entry.name}`);
          button.append(role);
          button.onclick = () => {
            if (entry.token) join(entry.id, { name: entry.name });
            else showPasskey(entry.id, button);
          };
        } else {
          button.onclick = () => resumeSolo(entry);
        }
        li.append(button);
        entries.append(li);
      }
    }
  }

  function drawAccount(): void {
    const signed = account.signedIn;
    el('world-account').hidden = !signed;
    buttonEl('arrival-resume').textContent = account.available
      ? '예전에 등록한 패스키로 복구'
      : account.decko
        ? '마을 패스키로 이어하기'
        : '패스키로 이어하기';
    el('world-account-title').textContent = signed ? game.accountLabel : '';
    buttonEl('account-sign-in').hidden = signed || !account.available;
    el('arrival-email').hidden = signed || !account.decko;
    buttonEl('account-solo').hidden = !signed || !account.scope || APP_MODE;
    el('account-help').textContent =
      signed && game.library.entries().some((entry) => entry.mode === 'solo') && !account.solo?.length
        ? '이 기기의 혼자 마을을 열고 ‘내 덱코’에서 계정에 복사하세요.'
        : signed && !account.worlds.length && !account.solo?.length
          ? '새 마을을 만들거나 기존 마을의 ‘내 덱코’에서 계정에 연결하세요.'
          : '';
    // A converted village has a local recovery token even when it belongs to this account.
    const worlds = account.worlds.filter(({ id }) => {
      const local = game.library.shared(id);
      return !local?.convertedFrom || !local.token;
    });
    const list = el('worlds-account');
    const solo = account.solo ?? [];
    list.hidden = !worlds.length && !solo.length;
    list.replaceChildren();
    for (const entry of [...solo, ...worlds]) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'world-row';
      const label = document.createElement('strong');
      label.textContent = entry.title;
      const role = document.createElement('span');
      if ('revision' in entry) {
        role.textContent = '혼자 마을';
        button.onclick = () => resumeCloud(entry.id);
      } else {
        role.textContent = `${entry.founder ? '내가 만든 마을' : '참가한 마을'} · ${entry.name}`;
        button.onclick = () => join(entry.id, { name: entry.name }, undefined, true, true);
      }
      button.append(label, role);
      li.append(button);
      list.append(li);
    }
  }

  async function refreshAccount(): Promise<void> {
    const current = ++accountRequest;
    const latest = await readAccount();
    if (current !== accountRequest) return;
    account = game.account = latest;
    if (!busy && ticket.open && !library.hidden) {
      drawAccount();
      if (page === 'login' && !canLogin()) showPage(loginFrom === 'invite' ? 'invite' : 'picker');
      else updateHeading();
    }
  }

  function loadAccount(): Promise<void> | null {
    if (__BUILD_TARGET__ !== 'web') return null;
    pendingAccount ??= refreshAccount().finally(() => {
      pendingAccount = null;
    });
    return pendingAccount;
  }

  function enterInvite(room: string): boolean {
    const entry = account.worlds.find((world) => world.id === room);
    if (!entry) return false;
    join(room, { name: entry.name }, undefined, true, true);
    return true;
  }

  const email = emailForm(setBusy, async () => {
    await refreshAccount();
    if (!account.signedIn) throw new Error('session');
    setBusy(false);
    drawAccount();
    if (loginFrom === 'invite') showPage('invite', buttonEl('arrival-join'));
    else showPage('picker');
  });

  buttonEl('account-solo').onclick = () => configure({ mode: 'solo' });
  buttonEl('account-sign-in').onclick = () => googleSignIn(loginFrom === 'invite' ? inviteCode(code.value) : '');
  buttonEl('account-sign-out').onclick = async () => {
    if (__IOS_SOLO__ || busy) return;
    setBusy(true);
    try {
      const response = await fetch('/auth/logout', { method: 'POST', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('logout');
      await refreshAccount();
      setBusy(false);
      drawAccount();
      showPage('picker', login);
    } catch {
      setBusy(false, '로그아웃하지 못했어요. 다시 시도해 주세요.');
    }
  };

  function canLogin(): boolean {
    return !account.signedIn && !!(account.available || account.decko);
  }

  function updateHeading(): void {
    login.hidden = page === 'login' || !canLogin();
    if (page === 'picker') {
      heading.textContent =
        __BUILD_TARGET__ === 'web' && !account.signedIn && !picker.querySelector('.world-row')
          ? '함께하기'
          : '마을 선택';
    } else heading.textContent = page === 'invite' ? '초대로 참가하기' : '로그인';
    const toTitle = page === 'picker' || (page === 'login' && loginFrom === 'title');
    back.hidden = toTitle && (!!game.soloId || !!game.owner);
    back.ariaLabel = toTitle ? '처음 화면으로 돌아가기' : '뒤로 가기';
  }

  function showPage(next: LibraryPage, focus?: HTMLElement): void {
    page = next;
    picker.hidden = page !== 'picker';
    el('arrival-invite').hidden = page !== 'invite';
    el('arrival-login').hidden = page !== 'login';
    updateHeading();
    code.removeAttribute('aria-invalid');
    buttonEl('arrival-resume').hidden = !canUsePasskeys() || !inviteCode(code.value);
    status.textContent = '';
    email.reset();
    if (!ticket.open) ticket.showModal();
    content.scrollTop = 0;
    if (focus?.getClientRects().length) focus.focus();
    else if (page === 'invite') code.focus();
    else if (page === 'login') (account.decko ? inputEl('login-email') : buttonEl('account-sign-in')).focus();
    else
      (picker.querySelector<HTMLButtonElement>('.world-row, .village-actions button:not([hidden])') ?? heading).focus();
  }

  buttonEl('open-invite').onclick = () => showPage('invite');
  login.onclick = () => {
    loginFrom = page === 'invite' ? 'invite' : 'picker';
    showPage('login');
  };

  function showLibrary(next: LibraryPage = 'picker', focus?: HTMLElement): void {
    firstRun = false;
    ticket.classList.remove('setup', 'simple');
    delete ticket.dataset.setupStep;
    el('arrival-step').hidden = true;
    buttonEl('arrival-back').hidden = false;
    arriveByBoat = false;
    task = null;
    game.arriving = true;
    form.hidden = passkey.hidden = true;
    library.hidden = false;
    if (__BUILD_TARGET__ === 'web' && !APP_MODE) {
      mountTitleArt(painter, game.season);
      el('title').hidden = false;
      el('title').classList.add('choosing');
    }
    setBusy(false);
    drawLibrary();
    // Never expose an old account's rows while rechecking the session.
    el('world-account').hidden = buttonEl('account-solo').hidden = true;
    el('worlds-account').replaceChildren();
    el('arrival-email').hidden = !account.decko;
    buttonEl('account-sign-in').hidden = !account.available;
    showPage(next, focus);
    void loadAccount();
  }

  function enterNow(): void {
    task = null;
    game.arriving = false;
    enterWorld();
  }

  function hideTitle(): void {
    const screen = el('title');
    screen.hidden = true;
    screen.classList.remove('setup-mode', 'leaving', 'choosing');
  }

  type FirstStop =
    | { kind: 'soloAccount'; world: SoloWorld }
    | { kind: 'accountWorld'; world: AccountWorld }
    | { kind: 'localWorld'; world: SavedWorld }
    | { kind: 'library' | 'newSolo'; world?: never };

  function firstStop(): FirstStop {
    if (account.signedIn && account.solo?.length) {
      if (account.solo.length === 1 && !account.worlds.length) return { kind: 'soloAccount', world: account.solo[0]! };
      return { kind: 'library' };
    }
    const cloud = account.signedIn && account.worlds.find((world) => world.founder);
    if (cloud) return { kind: 'accountWorld', world: cloud };
    const worlds = game.library.entries().filter((entry) => !__IOS_SOLO__ || entry.mode === 'solo');
    const ownedGuest = worlds.find((world) => world.mode === 'shared' && world.founder && world.token);
    if (ownedGuest) return { kind: 'localWorld', world: ownedGuest };
    const solo = worlds.find((world) => world.mode === 'solo');
    if (solo) return { kind: 'localWorld', world: solo };
    const ownedWithoutToken = worlds.find((world) => world.mode === 'shared' && world.founder);
    if (ownedWithoutToken && canUsePasskeys()) return { kind: 'localWorld', world: ownedWithoutToken };
    // Signed-in players with no owned world should be able to make a shared one
    // or visit their existing invitations rather than accidentally starting offline.
    if (account.signedIn || worlds.length) return { kind: 'library' };
    return { kind: 'newSolo' };
  }

  function backToTitle(): void {
    if (busy || game.owner || game.soloId) return;
    task = null;
    firstRun = false;
    linkRoom = undefined;
    email.reset();
    ticket.close();
    hideTitle();
    showTitle(titleReturn);
  }

  function goBack(): void {
    if (page === 'invite') showPage('picker', buttonEl('open-invite'));
    else if (page === 'login' && loginFrom !== 'title') showPage(loginFrom, login);
    else backToTitle();
  }
  back.onclick = goBack;

  function showTitle(focus = buttonEl('title-start')): void {
    game.arriving = true;
    const screen = el('title');
    screen.hidden = false;
    mountTitleArt(painter, game.season);
    const start = buttonEl('title-start');
    const worlds = buttonEl('title-worlds');
    const signIn = buttonEl('title-login');
    const webMenu = __BUILD_TARGET__ === 'web' && !APP_MODE;
    let started = false;
    let preview: FirstStop | undefined;
    let previewScope: string | undefined;
    function renderMenu(): void {
      if (!webMenu || screen.hidden || ticket.open) return;
      preview = firstStop();
      const destination = el('title-destination');
      previewScope = account.scope;
      destination.hidden = !preview.world;
      destination.textContent = preview.world?.title ?? '';
      el('title-action').textContent = preview.world
        ? '이어하기'
        : preview.kind === 'newSolo'
          ? '혼자 시작하기'
          : '마을 선택';
      worlds.hidden = preview.kind === 'library';
      worlds.textContent = preview.kind === 'newSolo' ? '함께하기' : '마을 선택';
      signIn.hidden = !canLogin();
    }
    renderMenu();
    (focus.hidden ? start : focus).focus({ preventScroll: true });
    if (webMenu) void loadAccount()?.then(renderMenu);
    const go = async (): Promise<void> => {
      if (started || screen.hidden || ticket.open) return;
      started = true;
      titleReturn = start;
      const shown = preview;
      const scope = previewScope;
      const ready = loadAccount();
      if (ready) await ready;
      if (screen.hidden || ticket.open) return;
      const next = firstStop();
      // Another tab may have changed the account or save since this button was shown.
      if (
        webMenu &&
        (next.kind === 'library' ||
          scope !== account.scope ||
          shown?.kind !== next.kind ||
          shown.world?.id !== next.world?.id ||
          shown.world?.title !== next.world?.title)
      ) {
        showLibrary();
        return;
      }
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const fade = calm ? 0 : 450;
      if (next.kind === 'newSolo') {
        screen.classList.add('setup-mode');
        setTimeout(() => {
          if (screen.hidden || ticket.open) return;
          enterOwnVillage(next);
        }, fade);
        return;
      }
      screen.classList.add('leaving');
      // In the app window the house is already waiting behind the title, so it fades away into the room.
      const handOver = (): void => {
        if (screen.hidden || ticket.open) return;
        if (!APP_MODE) hideTitle();
        enterOwnVillage(next);
        if (APP_MODE) setTimeout(hideTitle, fade);
      };
      if (APP_MODE) handOver();
      else setTimeout(handOver, fade);
    };
    start.onclick = () => void go();
    worlds.onclick = () => {
      titleReturn = worlds;
      if (!webMenu) hideTitle();
      showLibrary();
    };
    signIn.onclick = () => {
      titleReturn = signIn;
      loginFrom = 'title';
      showLibrary('login');
    };
    screen.onclick = webMenu
      ? null
      : (event) => {
          if (!(event.target instanceof Element && event.target.closest('button'))) void go();
        };
  }

  function enterOwnVillage(next: FirstStop): void {
    if (next.kind === 'soloAccount') {
      showLibrary();
      void resumeCloud(next.world.id);
    } else if (next.kind === 'accountWorld') {
      const world = next.world;
      showLibrary();
      join(world.id, { name: world.name }, undefined, true, true);
    } else if (next.kind === 'localWorld') {
      const world = next.world;
      if (world.mode === 'solo') {
        resumeSolo(world);
      } else {
        showLibrary();
        if (world.token) join(world.id, { name: world.name });
        else showPasskey(world.id);
      }
    } else if (next.kind === 'library') showLibrary();
    else {
      showLibrary();
      el('title').classList.remove('choosing');
      firstRun = true;
      configure({ mode: 'solo' });
    }
  }

  const houseNames: Readonly<Record<HomeStyle, string>> = {
    gable: '뾰족 지붕집',
    shed: '한쪽 지붕집',
    split: '두 지붕집',
    porch: '작은 마루집',
  };

  function resetHouses(): void {
    if (!houseChoices.childElementCount) {
      for (const style of HOME_STYLES) {
        const pick = document.createElement('label');
        const radio = document.createElement('input');
        radio.name = 'starter-house-style';
        radio.type = 'radio';
        radio.value = style;
        const preview = document.createElement('canvas');
        preview.width = 152;
        preview.height = 120;
        preview.setAttribute('aria-hidden', 'true');
        const brush = preview.getContext('2d')!;
        paintAHouseShadow(brush, preview.width, preview.height);
        paintAHouse(brush, preview.width, preview.height, ROOFS[houseRoof(0, 'original', style)], style);
        const caption = document.createElement('span');
        caption.textContent = houseNames[style];
        pick.append(radio, preview, caption);
        houseChoices.append(pick);
      }
    }
    const standard = houseChoices.querySelector<HTMLInputElement>(`input[value="${DEFAULT_HOME_STYLE}"]`);
    if (standard) standard.checked = true;
  }

  function drawTerrains(): void {
    if (terrainsDrawn) return;
    terrainsDrawn = true;
    const picker = el('arrival-terrains');
    for (const preset of [...TERRAIN_PRESETS, { recipe: undefined, name: '처음 보는 섬' }]) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'arrival-terrain';
      radio.value = preset.recipe?.seed ?? '';
      const caption = document.createElement('span');
      caption.textContent = preset.name;
      if (preset.recipe) {
        const miniature = document.createElement('canvas');
        miniature.width = 328;
        miniature.height = 174;
        miniature.setAttribute('aria-hidden', 'true');
        label.append(radio, miniature, caption);
        paintTerrainPreview(miniature, preset.recipe, true);
      } else label.append(radio, caption);
      picker.append(label);
    }
  }

  function configure(next: Task): void {
    if (__IOS_SOLO__ && next.mode !== 'solo') return;
    if (next.mode === 'shared' && account.available && !account.signedIn) {
      googleSignIn();
      return;
    }
    task = next;
    villageStep = false;
    previewSeed = next.mode === 'solo' ? newWorldId() : '';
    const identity = game.library.identity;
    if (!firstRun) hideTitle();
    library.hidden = true;
    form.hidden = false;
    back.hidden = login.hidden = true;
    heading.textContent =
      next.mode === 'join' ? '마을에 방문하기' : next.mode === 'solo' ? '혼자 마을 만들기' : '공유 마을 만들기';
    buttonEl('world-submit').textContent = next.mode === 'join' ? '주민으로 참가' : '마을 만들기';
    el('world-title-field').hidden = next.mode === 'join';
    title.disabled = next.mode === 'join';
    title.required = next.mode !== 'join';
    title.value = '';
    title.setCustomValidity('');
    name.required = true;
    name.value = identity?.name ?? '';
    name.setCustomValidity('');
    dye.reset(avatarColor(identity?.color, identity?.kind ?? 'red'));
    const plain = ticket.querySelector<HTMLInputElement>('input[name="arrival-accessory"][value="none"]');
    if (plain) plain.checked = true;
    const radios = [...options.querySelectorAll<HTMLInputElement>('input')];
    (radios.find((option) => option.value === identity?.kind) ?? radios[0])!.checked = true;
    repaint();
    status.textContent = '';
    el('terrain-field').hidden = next.mode !== 'solo' || firstRun;
    resetHouses();
    el('starter-house-field').hidden = firstRun;
    el('arrival-accessory-field').hidden = next.mode !== 'solo';
    if (next.mode === 'solo') {
      drawTerrains();
      const choices = el('arrival-terrains').querySelectorAll<HTMLInputElement>('input');
      // Focus a real map to begin with, without giving every newcomer the same layout.
      const index = Number.parseInt(previewSeed.slice(-1), 16) % TERRAIN_PRESETS.length;
      if (choices[index]) choices[index].checked = true;
    }
    ticket.classList.add('setup');
    delete ticket.dataset.setupStep;
    ticket.classList.toggle('simple', firstRun);
    buttonEl('arrival-back').hidden = firstRun;
    buttonEl('arrival-back').textContent = page === 'invite' ? '← 초대로 참가하기' : '← 마을 선택';
    buttonEl('arrival-next').hidden = true;
    buttonEl('arrival-avatar-back').hidden = true;
    if (firstRun) {
      title.value = '내 마을';
      setFirstStep(false);
    } else {
      el('arrival-step').hidden = true;
      el('avatar-identity-fields').hidden = false;
      if (next.mode === 'solo') {
        villageStep = true;
        ticket.dataset.setupStep = 'village';
        updateVillageChoice();
      }
      buttonEl('world-submit').hidden = false;
      adjustViewport();
      (next.mode === 'join' ? name : title).focus({ preventScroll: true });
    }
  }

  function adjustViewport(): void {
    if (!ticket.open || !ticket.classList.contains('setup')) return;
    const height = viewport?.height ?? window.innerHeight;
    const offset = viewport?.offsetTop ?? 0;
    ticket.style.setProperty('--setup-viewport', `${height}px`);
    ticket.style.setProperty('--setup-offset', `${offset}px`);
    const control = document.activeElement;
    if (control instanceof HTMLInputElement && content.contains(control)) {
      const inputBounds = control.getBoundingClientRect();
      const panelBounds = content.getBoundingClientRect();
      if (inputBounds.bottom > panelBounds.bottom - 12)
        content.scrollTop += inputBounds.bottom - panelBounds.bottom + 12;
      else if (inputBounds.top < panelBounds.top + 12) content.scrollTop -= panelBounds.top + 12 - inputBounds.top;
    }
  }
  viewport?.addEventListener('resize', adjustViewport);
  viewport?.addEventListener('scroll', adjustViewport);
  window.addEventListener('resize', () => {
    adjustViewport();
    requestAnimationFrame(adjustViewport);
  });

  function selectedRecipe(): MapRecipe | undefined {
    const seed = form.querySelector<HTMLInputElement>('input[name="arrival-terrain"]:checked')?.value;
    return (
      TERRAIN_PRESETS.find(({ recipe }) => recipe.seed === seed)?.recipe ??
      (previewSeed ? { version: CURRENT_ISLAND_VERSION, seed: previewSeed } : undefined)
    );
  }

  function updateVillageChoice(): void {
    const selected = form.querySelector<HTMLInputElement>('input[name="arrival-terrain"]:checked')?.value;
    const preset = TERRAIN_PRESETS.find((candidate) => candidate.recipe.seed === selected);
    el('setup-caption').textContent = preset?.name ?? '처음 보는 섬';
  }

  function setFirstStep(isVillage: boolean): void {
    villageStep = isVillage;
    ticket.dataset.setupStep = isVillage ? 'village' : 'avatar';
    heading.textContent = isVillage ? '어느 마을에 살까요?' : '나의 덱코';
    const marker = el('arrival-step');
    marker.hidden = false;
    marker.textContent = isVillage ? '2 / 2 · 마을' : '1 / 2 · 덱코';
    name.required = !isVillage;
    title.required = isVillage;
    el('avatar-identity-fields').hidden = isVillage;
    el('world-title-field').hidden = !isVillage;
    el('terrain-field').hidden = !isVillage;
    el('starter-house-field').hidden = !isVillage;
    buttonEl('arrival-next').hidden = isVillage;
    buttonEl('arrival-avatar-back').hidden = false;
    buttonEl('arrival-avatar-back').textContent = isVillage ? '← 덱코' : '← 처음 화면';
    const submit = buttonEl('world-submit');
    submit.hidden = !isVillage;
    submit.textContent = '마을로 들어가기';
    if (isVillage) updateVillageChoice();
    else repaint();
    content.scrollTop = 0;
    adjustViewport();
    if (!isVillage && matchMedia('(pointer: fine)').matches) name.focus({ preventScroll: true });
    else heading.focus({ preventScroll: true });
  }

  function nextFirstStep(): void {
    if (!name.value.trim()) {
      name.setCustomValidity('이름을 입력해 주세요.');
      name.reportValidity();
      return;
    }
    setFirstStep(true);
  }
  buttonEl('arrival-next').onclick = nextFirstStep;
  buttonEl('arrival-avatar-back').onclick = () => (villageStep ? setFirstStep(false) : backToTitle());
  el('arrival-terrains').addEventListener('change', updateVillageChoice);

  let passkeyReturn: HTMLElement | undefined;
  function showPasskey(room = '', trigger?: HTMLElement): void {
    if (!canUsePasskeys()) {
      status.textContent = '패스키를 지원하는 브라우저에서 이 월드를 열어 주세요.';
      return;
    }
    passkeyReturn = trigger;
    library.hidden = true;
    passkey.hidden = false;
    back.hidden = login.hidden = true;
    heading.textContent = '내 덱코로 돌아가기';
    buttonEl('arrival-resume-back').textContent = page === 'invite' ? '← 초대로 참가하기' : '← 마을 선택';
    passkeyCode.hidden = el('arrival-resume-room').hidden = !!room;
    passkeyCode.value = room || code.value;
    setBusy(false);
    (room ? buttonEl('arrival-sign-in') : passkeyCode).focus();
  }

  buttonEl('arrival-resume').onclick = () => showPasskey(inviteCode(code.value), buttonEl('arrival-resume'));
  buttonEl('arrival-resume-back').onclick = () => {
    linkRoom = undefined;
    showLibrary(page, passkeyReturn);
  };
  passkey.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const room = inviteCode(passkeyCode.value);
    if (!room) {
      el('arrival-resume-status').textContent = '초대 링크나 마을 코드를 확인해 주세요.';
      passkeyCode.focus();
      el('arrival-resume-status').scrollIntoView({ block: 'nearest' });
      return;
    }
    retryFocus = buttonEl('arrival-sign-in');
    setBusy(true, '기기에서 패스키를 선택해 주세요.');
    connect(game, room, '', networkHooks, { usePasskey: true, arriveByBoat });
  });

  function previousStep(): void {
    if (busy) return;
    if (firstRun && villageStep) setFirstStep(false);
    else if (!passkey.hidden) buttonEl('arrival-resume-back').click();
    else if (task && !firstRun) buttonEl('arrival-back').click();
    else if (firstRun) backToTitle();
    else goBack();
  }
  // Repeated native cancel events can be non-cancelable. Keep the dialog open between steps.
  ticket.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    if (!event.repeat && !event.isComposing && event.keyCode !== 229) previousStep();
  });
  ticket.addEventListener('cancel', (event) => {
    event.preventDefault();
    previousStep();
  });
  name.addEventListener('input', () => {
    name.setCustomValidity('');
    if (!villageStep) el('setup-caption').textContent = name.value.trim() || '처음 만난 덱코';
  });
  title.addEventListener('input', () => {
    title.setCustomValidity('');
  });
  code.addEventListener('input', () => {
    buttonEl('arrival-resume').hidden = !canUsePasskeys() || !inviteCode(code.value);
    code.removeAttribute('aria-invalid');
    status.textContent = '';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!task || busy) return;
    if (firstRun && !villageStep) return nextFirstStep();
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
    const homeStyle =
      readHomeStyle(houseChoices.querySelector<HTMLInputElement>('input:checked')?.value) ?? DEFAULT_HOME_STYLE;
    if (!account.signedIn) game.library.rememberIdentity(identity);
    if (task.mode === 'solo') {
      const opened = game.openSolo(
        newWorldId(),
        worldName,
        { ...identity, accessory: accessory(), homeStyle },
        selectedRecipe(),
        account.scope ? { scope: account.scope } : 'resume',
      );
      if (!opened) return reportReadFailure(true);
      finish();
    } else if (task.mode === 'shared') join(newWorldId(), { ...identity, homeStyle }, worldName, account.signedIn);
    else if (task.mode === 'join') join(task.room, { ...identity, homeStyle }, undefined, account.signedIn);
  });
  el('arrival-invite').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || __BUILD_TARGET__ === 'solo') return;
    await pendingAccount;
    if (busy || library.hidden || page !== 'invite' || !ticket.open) return;
    const room = inviteCode(code.value);
    if (!room) {
      code.setAttribute('aria-invalid', 'true');
      status.textContent = '초대 링크나 마을 코드를 확인해 주세요.';
      code.focus();
      status.scrollIntoView({ block: 'nearest' });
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
    if (!busy && !library.hidden && page === 'picker' && ticket.open) configure({ mode: 'shared' });
  };
  buttonEl('arrival-back').onclick = () => {
    if (page === 'invite') return showLibrary('invite', code);
    const solo = account.scope ? 'account-solo' : 'arrival-solo';
    showLibrary('picker', buttonEl(task?.mode === 'solo' ? solo : 'arrival-new'));
  };

  return {
    show(loginRequested = false) {
      loginFrom = 'picker';
      showLibrary(loginRequested && canLogin() ? 'login' : 'picker');
    },
    offerInvite(room: string) {
      if (__IOS_SOLO__) return;
      arrivingInvite = room;
      if (ready && !busy) {
        hideTitle();
        code.value = room;
        showLibrary('invite', buttonEl('arrival-join'));
      }
    },
    /** Turns the solo village that is open now into a shared one with the same island, so friends can be invited. */
    convert() {
      const sourceId = game.soloId;
      if (__IOS_SOLO__ || !sourceId || game.owner || game.cloud) return;
      game.sync();
      if (!game.save()) return void game.notice('원래 마을을 저장하지 못했어요. 공유로 바꾸지 않았어요.');
      const s = game.state;
      const { kind, color, homeStyle } = s;
      const name = s.name || game.library.identity?.name || '덱코';
      const { xp, affection, hunger } = viewGrowth(s, game.worldNow());
      const carry: Carry = {
        ground: s.ground,
        pocket: s.pocket,
        coins: s.coins,
        harvest: s.harvest,
        fruit: s.fruit,
        fish: s.fish,
        catches: s.catches,
        bought: s.bought,
        potted: s.potted,
        accessory: s.accessory,
        roof: s.roof,
        decor: s.decor,
        xp,
        affection,
        hunger,
      };
      showLibrary();
      join(newWorldId(), { name, kind, color, homeStyle }, game.worldTitle, account.signedIn, false, {
        sourceId,
        map: game.layout.recipe ?? null,
        carry,
      });
    },
    visit(room: string) {
      if (__IOS_SOLO__) return;
      showLibrary();
      arriveByBoat = true;
      if (enterInvite(room)) return;
      const saved = game.library.shared(room);
      if (saved?.token) join(room, { name: saved.name });
      else if (saved) showPasskey(room);
      else configure({ mode: 'join', room });
    },
    ready() {
      if (ready) return;
      ready = true;
      title.maxLength = WORLD_TITLE_MAX_LENGTH;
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
      options.addEventListener('change', repaint);
      for (const [value, label] of ACCESSORY_NAMES) {
        const chip = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'arrival-accessory';
        radio.value = value;
        radio.checked = value === 'none';
        radio.addEventListener('change', repaint);
        chip.append(radio, label);
        el('arrival-accessories').append(chip);
      }
      const invited = arrivingInvite ?? (__BUILD_TARGET__ === 'web' ? inviteCode(location.href) : '');
      if (
        __IOS_SOLO__ ||
        (!invited && !params.has('login') && (params.has('title') || (!params.has('test') && !params.has('intro'))))
      ) {
        showTitle();
        return;
      }
      if (params.has('test') && !params.has('intro') && !invited) {
        const position = game.p;
        if (!game.openSolo(LEGACY_SOLO, '내 첫 마을', undefined, undefined, 'fixture')) return reportReadFailure();
        if (!game.state.start && !game.layout.recipe) game.p = position;
        return;
      }
      if (invited) code.value = invited;
      if (invited) showLibrary('invite', buttonEl('arrival-join'));
      else showLibrary();
      if (params.has('login')) {
        const outcome = params.get('login');
        history.replaceState(null, '', location.pathname + location.hash);
        if (outcome === 'success') return;
        if (outcome === 'link' && invited && __BUILD_TARGET__ === 'web') {
          void loadAccount()?.then(() => {
            if (busy || library.hidden || !ticket.open) return;
            if (!account.signedIn) {
              status.textContent = 'Google 로그인 세션을 확인하지 못했어요. 다시 로그인해 주세요.';
              return;
            }
            // A login never replaces or links a resident by itself. Restore
            // the existing browser proof, or ask for the old passkey first.
            linkRoom = invited;
            const saved = game.library.shared(invited);
            if (saved?.token) join(invited, { name: saved.name });
            else showPasskey(invited);
          });
        } else if (outcome === 'unavailable') {
          status.textContent = '지금은 Google 로그인을 사용할 수 없어요.';
        } else {
          status.textContent = 'Google 로그인에 실패했어요. 다시 시도해 주세요.';
        }
      }
    },
  };
}
