// Client side of the shared space: connect, rejoin with the saved token, and apply server messages.

import { INVITE_PATTERN, TOKEN_PATTERN } from '../shared/content';
import { FISH_IDS } from '../shared/fishing';
import type { HomeStyle } from '../shared/house-style';
import { HARBOR } from '../shared/island';
import type { MailResponse } from '../shared/mail';
import { mapRecipeSchema } from '../shared/map-recipe';
import {
  type ChatEntry,
  type ImportVillageMessage,
  MAX_VILLAGE_IMPORT_BYTES,
  type PasskeyMode,
  type Presence,
  type SelfState,
} from '../shared/protocol';
import type { Point } from '../shared/village';
import type { Game, Peer } from './app';
import { isIosApp, networkOrigin } from './mobile';
import { passkeyProof } from './passkeys';
import { el } from './ui/dom';
import { type SharedWorld, sharedLabel } from './world-library';

export interface VillageConversion extends Pick<ImportVillageMessage, 'map' | 'carry'> {
  sourceId: string;
}

export interface NetHooks {
  /** Repaints the chat log after room history changes. */
  drawLog(): void;
  closePanel(): void;
  mail?(response: MailResponse): void;
  connectFailed?(message: string): void;
  profileChanged?(message: string, ok: boolean): void;
  accountStatus?(message: string): void;
  passkeyStatus?(message: string, pending: boolean): void;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

interface ResultMessage {
  type: 'result';
  id?: string;
  ok?: boolean;
  message?: string;
  self: SelfState;
  serverNow?: number;
}

interface EffectMessage {
  type: 'effect';
  action?: string;
  kind?: string;
  name?: string;
  actorId?: string;
  actor?: string;
  id?: string;
  x?: number;
  y?: number;
  index?: number;
}

export function connect(
  game: Game,
  room: string,
  name: string,
  hooks: NetHooks,
  {
    resuming = false,
    kind,
    color,
    homeStyle,
    title,
    usePasskey = false,
    useAccount = false,
    accountResume = false,
    arriveByBoat = false,
    conversion,
  }: {
    resuming?: boolean;
    kind?: string;
    color?: string;
    homeStyle?: HomeStyle;
    title?: string;
    usePasskey?: boolean;
    useAccount?: boolean;
    accountResume?: boolean;
    arriveByBoat?: boolean;
    conversion?: VillageConversion;
  } = {},
): void {
  if (__BUILD_TARGET__ === 'solo') {
    const text = '이 파일에서는 혼자 월드만 열 수 있어요.';
    game.notice(text);
    hooks.connectFailed?.(text);
    return;
  }
  // A new world starts on foot; a reconnect to the same world keeps riding.
  if (!resuming) {
    game.riding = false;
    game.hut = null;
    game.climb = null;
  }
  if ((isIosApp || location.hostname === 'land.decko.party') && !INVITE_PATTERN.test(room)) {
    const text = '마을 초대 링크나 32자리 코드를 확인해 주세요.';
    game.notice(text);
    hooks.connectFailed?.(text);
    return;
  }
  clearTimeout(game.retryTimer);
  game.socket?.close();

  game.roomName = room;
  game.profileName = name;
  game.netStatus = resuming ? 'reconnecting' : 'connecting';
  el('netState').textContent = resuming ? '다시 연결 중' : '연결 중';
  if (!resuming) {
    game.accountJoined = useAccount;
    game.accountLinked = false;
    game.retryCount = 0;
    game.guestToken = undefined;
    game.passkeySession = undefined;
  }
  const saved = game.library.shared(room);

  const query = new URLSearchParams({ room: room.toLowerCase() });
  if (arriveByBoat && !resuming && title === undefined) query.set('arrival', 'harbor');
  const ws = new WebSocket(`${networkOrigin().replace(/^http/, 'ws')}/village?${query}`);
  game.socket = ws;
  game.resetElevationConnection();

  let failure = '';
  const expire = () => {
    if (game.socket !== ws) return;
    failure = '마을과의 연결이 끊겼어요. 다시 시도해 주세요.';
    ws.close();
  };
  let deadline = window.setTimeout(expire, 9_000);
  let registrationTimer = 0;
  ws.onopen = () => {
    if (game.socket !== ws) return;
    if (usePasskey) game.send({ type: 'passkey-start', mode: 'sign-in' });
    else if (conversion && title !== undefined) {
      const raw = JSON.stringify({
        type: 'import-village',
        room,
        name,
        title,
        kind,
        color,
        homeStyle,
        account: useAccount,
        scope: game.account.scope,
        map: conversion.map,
        carry: conversion.carry,
      } satisfies ImportVillageMessage);
      if (new TextEncoder().encode(raw).length > MAX_VILLAGE_IMPORT_BYTES) {
        failure = '마을 저장이 너무 커서 공유로 바꾸지 못했어요. 원래 마을은 그대로 있어요.';
        ws.close();
      } else ws.send(raw);
    } else {
      const session = resuming ? game.passkeySession : undefined;
      const token = session ? undefined : (game.guestToken ?? saved?.token);
      game.send({
        type: 'join',
        room,
        name,
        kind,
        color,
        homeStyle,
        create: title !== undefined,
        title,
        token: game.accountJoined ? undefined : token,
        session: game.accountJoined ? undefined : session,
        account: game.accountJoined,
        scope: game.account.scope,
        resume: game.accountJoined ? accountResume || resuming : !!saved || resuming,
      });
    }
  };

  const finishPasskey = async (mode: PasskeyMode, options: unknown) => {
    if (mode === 'sign-in') {
      clearTimeout(deadline);
      deadline = window.setTimeout(expire, 125_000);
    } else {
      window.clearTimeout(registrationTimer);
      registrationTimer = window.setTimeout(() => {
        if (game.socket === ws) hooks.passkeyStatus?.('등록 결과를 확인하지 못했어요. 다시 시도해 주세요.', false);
      }, 125_000);
      hooks.passkeyStatus?.('기기에서 패스키를 만들어 주세요.', true);
    }
    try {
      const response = await passkeyProof(mode, options);
      if (game.socket === ws && ws.readyState === WebSocket.OPEN) game.send({ type: 'passkey-finish', response });
    } catch {
      if (game.socket !== ws || ws.readyState !== WebSocket.OPEN) return;
      const message = '패스키 인증이 완료되지 않았어요. 다시 시도해 주세요.';
      if (mode === 'sign-in') {
        failure = message;
        ws.close();
      } else {
        clearTimeout(registrationTimer);
        hooks.passkeyStatus?.(message, false);
      }
    }
  };

  ws.onmessage = (event) => {
    if (game.socket !== ws) return;
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(String(event.data)) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = m.type;
    if (
      (type === 'elevation-position' || type === 'elevation-jump-result') &&
      typeof m.x === 'number' &&
      typeof m.y === 'number'
    ) {
      if (type === 'elevation-position') game.correctElevationPosition(m.x, m.y);
      else if (typeof m.sequence === 'number' && typeof m.hunger === 'number')
        game.receiveElevationJump(m.sequence, m.ok === true, m.x, m.y, m.hunger);
    } else if (type === 'passkey-options' && (m.mode === 'register' || m.mode === 'sign-in')) {
      void finishPasskey(m.mode, m.options);
    } else if (type === 'google-linked') {
      const announced = game.accountLinked !== (m.linked === true);
      game.accountLinked = m.linked === true;
      if (announced || typeof m.error === 'string')
        hooks.accountStatus?.(
          typeof m.error === 'string' ? m.error : game.accountLinked ? `${game.accountLabel}에 연결됐어요.` : '',
        );
    } else if (type === 'passkey-saved' && game.onlineSelf) {
      clearTimeout(registrationTimer);
      game.onlineSelf.hasPasskey = true;
      // Replacement invalidates the previous reconnection credential.
      if (!game.guestToken && typeof m.session === 'string') game.passkeySession = m.session;
      hooks.passkeyStatus?.('패스키를 저장했어요.', false);
    } else if (type === 'passkey-error') {
      const message = String(m.message);
      if (game.owner) {
        clearTimeout(registrationTimer);
        hooks.passkeyStatus?.(message, false);
      } else {
        failure = message;
        ws.close();
      }
    } else if (type === 'welcome') {
      window.clearTimeout(deadline);
      const recipe = mapRecipeSchema.optional().safeParse(m.map);
      if (!recipe.success) {
        failure = '이 마을의 지도를 열 수 없어요. 게임을 새로고침해 주세요.';
        ws.close();
        return;
      }
      const oldPos = { ...game.p };
      const oldSlot = game.slot;
      const oldLayout = game.layout;
      game.acceptSharedSession(room, m.id as string, name, recipe.data, resuming);
      game.world(m.world as never);
      game.setSlot(m.slot as number);
      const position = m.position as Partial<Point> | undefined;
      if (typeof position?.x === 'number' && typeof position.y === 'number')
        game.correctElevationPosition(position.x, position.y);
      else if (resuming && oldLayout === game.layout && oldSlot === game.slot && game.isClear(oldPos.x, oldPos.y))
        game.p = oldPos;
      game.netStatus = 'online';
      game.retryCount = 0;
      game.actionPending.clear();

      if (typeof m.token === 'string') game.guestToken = m.token;
      if (typeof m.session === 'string') game.passkeySession = m.session;
      const peers = (m.peers as Presence[] | undefined) ?? [];
      game.peers = new Map(peers.filter((a) => a.id !== game.owner).map((a) => [a.id, a as Peer]));
      game.spoke = undefined;
      game.roomMessages = (m.messages as ChatEntry[] | undefined) ?? [];
      if (!resuming) game.queued = 0;
      if (Number.isFinite(m.serverNow)) game.clockSkew = (m.serverNow as number) - Date.now();
      game.palette(m.self as SelfState);
      // Older islands have no authoritative welcome position.
      if (arriveByBoat && !position && !resuming && !game.indoors) {
        game.p = game.layout.walking.arrival(HARBOR, (x, y) => game.isClear(x, y));
      }
      game.worldTitle = game.worldState?.title || sharedLabel(room);
      const shared: SharedWorld = {
        mode: 'shared',
        id: room,
        title: game.worldTitle,
        name: game.profileName,
        token: game.guestToken,
        founder: game.slot === 0,
      };
      const persisted = conversion
        ? !!shared.token &&
          TOKEN_PATTERN.test(shared.token) &&
          game.library.rememberConversion(conversion.sourceId, { ...shared, token: shared.token })
        : game.accountJoined || game.library.remember(shared);
      el('netState').textContent = '공유 마을';
      hooks.drawLog();
      game.publish(true);
      hooks.closePanel();
      if (!resuming)
        game.notice(
          persisted
            ? `${game.worldTitle}에 오신 걸 환영해요!`
            : conversion
              ? '공유 마을의 주민 정보를 저장하지 못했어요. 원래 마을은 그대로 있어요.'
              : '이 브라우저에 주민 정보를 저장하지 못했어요.',
        );
    } else if (type === 'mail-unread' || type === 'mail-inbox' || type === 'mail-result') {
      hooks.mail?.(m as unknown as MailResponse);
    } else if (type === 'world') game.world((m.world ?? m) as never);
    else if (type === 'state') {
      if (Number.isFinite(m.serverNow)) game.clockSkew = (m.serverNow as number) - Date.now();
      game.world(m.world as never);
      game.palette(m.self as SelfState);
    } else if (type === 'result') onResult(game, m as unknown as ResultMessage, hooks);
    else if (type === 'effect') onEffect(game, m as unknown as EffectMessage);
    else if (type === 'presence' && m.id !== game.owner) {
      const old = game.peers.get(m.id as string);
      const peer = m as unknown as Peer;
      if (!peer.busy && old && !old.busy) {
        peer.drawX = old.drawX ?? old.x;
        peer.drawY = old.drawY ?? old.y;
      }
      if (!peer.busy && !peer.climb) peer.spoke = old?.spoke;
      game.peers.set(peer.id, peer);
    } else if (type === 'leave') game.peers.delete(m.id as string);
    else if (type === 'chat') {
      const entry = m as unknown as ChatEntry;
      game.roomMessages.push(entry);
      game.roomMessages = game.roomMessages.slice(-30);
      const speaker = entry.id === game.owner ? game : game.peers.get(entry.id);
      if (speaker) speaker.spoke = { text: entry.text, until: game.t + 5 };
      if (game.friendChat && !game.indoors) hooks.drawLog();
      else if (entry.id !== game.owner) game.queued++;
    } else if (type === 'error') {
      failure = (m.message as string) || '마을에 들어오지 못했어요.';
      game.notice(failure);
      if (!game.owner) hooks.connectFailed?.(failure);
    }
  };

  ws.onerror = () => {
    if (game.socket !== ws) return;
    if (!game.owner && !resuming) failure = '서버에 연결하지 못했어요. 마을 주소와 연결을 확인해 주세요.';
  };

  ws.onclose = () => {
    window.clearTimeout(deadline);
    window.clearTimeout(registrationTimer);
    if (game.socket !== ws) return;
    game.socket = null;
    if (game.owner) hooks.passkeyStatus?.('', false);
    game.worldReady = false;
    if (game.modal === 'shop' && [...game.actionPending.keys()].some((key) => key.startsWith('buy:'))) {
      game.purchaseFeedback('연결이 끊겼어요. 다시 연결되면 보관함을 확인해 주세요.');
    }
    game.actionPending.clear();
    if (game.owner || resuming) {
      game.netStatus = 'reconnecting';
      game.resetIdle();
      game.autoWorking = false;
      el('netState').textContent = '다시 연결 중';
      game.peers.clear();
      game.route = [];
      game.target = null;
      if (game.retryCount < 4) {
        const wait = 700 * 2 ** game.retryCount++;
        game.retryTimer = window.setTimeout(
          () => connect(game, game.roomName, game.profileName, hooks, { resuming: true }),
          wait,
        );
      } else {
        el('netState').textContent = '재연결 필요';
        game.notice('연결이 돌아오면 ‘마을 선택’에서 다시 들어와 주세요.');
      }
    } else {
      game.netStatus = 'solo';
      el('netState').textContent = '혼자 월드';
      game.notice(failure || '마을에 들어가지 못했어요.');
      hooks.connectFailed?.(failure || '마을에 들어가지 못했어요.');
      hooks.drawLog();
    }
  };
}

export async function leaveWorld(game: Game): Promise<boolean> {
  game.sync();
  game.save();
  const cloud = game.cloud;
  if (cloud) {
    await cloud.flush();
    if (cloud !== game.cloud) return false;
  }
  if (game.saveIssue && !window.confirm(`${game.saveIssue}\n\n이번 변경을 저장하지 않고 나갈까요?`)) return false;
  clearTimeout(game.retryTimer);
  const ws = game.socket;
  game.socket = null;
  ws?.close();
  game.state = game.freshState();
  game.closeSoloSession();
  game.owner = null;
  game.worldState = null;
  game.onlineSelf = null;
  game.passkeySession = undefined;
  game.accountJoined = false;
  game.accountLinked = false;
  game.guestToken = undefined;
  game.worldReady = false;
  game.worldTitle = '';
  game.homeSlots = [];
  game.clockSkew = 0;
  game.peers.clear();
  game.roomMessages = [];
  game.spoke = undefined;
  game.unreadLetters = 0;
  game.queued = 0;
  game.actionPending.clear();
  game.activeRoom = '';
  game.latestCatch = undefined;
  game.roomName = '';
  game.profileName = '';
  game.friendChat = false;
  game.composing = false;
  game.fx = [];
  game.spaceEvents = [];
  game.waveEnds = 0;
  game.restAt = -Infinity;
  game.tool = 'hand';
  game.netStatus = 'solo';
  el('netState').textContent = '혼자 월드';
  game.useMap();
  game.setSlot(0);
  game.notice('');
  return true;
}

function onResult(game: Game, m: ResultMessage, hooks: NetHooks): void {
  let action: string | undefined;
  let op: string | undefined;
  let index: string | undefined;
  for (const [k, v] of game.actionPending) {
    if (v === m.id) {
      [action, op, index] = k.split(':');
      game.actionPending.delete(k);
      break;
    }
  }
  if (Number.isFinite(m.serverNow)) game.clockSkew = m.serverNow! - Date.now();
  const fishing = game.state.fishing;
  const catches = game.state.catches;
  game.palette(m.self);
  let announced = false;
  if (action === 'reel') {
    if (fishing) game.showReel(fishing, !!m.ok);
    if (m.ok) {
      // A sync can clear the displayed line before the result arrives. Count
      // changes are authoritative there; never redraw a guessed local species.
      const id = fishing?.species ?? FISH_IDS.find((fish) => (m.self.catches?.[fish] ?? 0) > (catches[fish] ?? 0));
      if (id) {
        if (!fishing?.species) game.announceCatch(id);
        announced = true;
      }
    }
  }
  if (action === 'buy' && m.message) game.purchaseFeedback(m.message);
  else if (!announced && m.message && (action !== 'rename' || game.modal !== 'profile')) game.notice(m.message);
  if (m.ok && action === 'tend' && op && index) game.tended(op, Number(index));
  if (m.ok && action === 'farm' && op && index) game.tendedFarm(op, Number(index));
  if (action === 'rename') hooks.profileChanged?.(m.message ?? '', !!m.ok);
  if (m.ok && action === 'style' && game.modal === 'style') hooks.closePanel();
  // The tree let nobody up: step back down to the squirrel without a second notice.
  if (!m.ok && action === 'climb-start' && game.climb) game.climb = null;
  if (m.ok && action === 'climb-finish') game.sound.beep(880, 0.12);
  if (m.ok && (action === 'plant' || action === 'harvest' || action === 'place-pot'))
    game.sound.beep(action === 'plant' ? 430 : 610, 0.065);
}

function onEffect(game: Game, m: EffectMessage): void {
  const action = m.action ?? m.kind ?? '';
  const who = m.name ?? '동료';
  const sender = m.actorId ?? m.actor ?? m.id ?? '';
  if (action === 'wave' && Number.isFinite(m.x) && Number.isFinite(m.y)) {
    game.burst(m.x!, m.y! - 40, 'bloom');
    const peer = game.peers.get(sender);
    if (peer) peer.spoke = { text: '안녕!', until: game.t + 2 };
    if (distance(game.p, { x: m.x!, y: m.y! }) < 250) game.noteEvent(`${who}님이 인사했어요.`);
  }
  if (action === 'place-pot') game.noteEvent(`${who}님이 집 앞에 화분을 놓았어요.`);
  if (action === 'climb-finish') game.noteEvent(`${who}님이 도토리나무 꼭대기에 올랐어요!`);
}
