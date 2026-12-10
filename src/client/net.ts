// Client side of the shared space: connect, rejoin with the saved token, and apply server messages.
import { INVITE_PATTERN } from '../shared/content';
import { mapRecipeSchema } from '../shared/map-recipe';
import type { ChatEntry, PasskeyMode, Presence, SelfState } from '../shared/protocol';
import type { Point } from '../shared/village';
import { defaultProfile, type Game, type Peer } from './app';
import { passkeyProof } from './passkeys';
import { el } from './ui/dom';

declare const __BUILD_TARGET__: 'web' | 'solo';

export interface NetHooks {
  /** Repaints the chat log after room history changes. */
  drawLog(): void;
  closePanel(): void;
  connectFailed?(message: string): void;
  entered?(): void;
  profileChanged?(message: string, ok: boolean): void;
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
    create = false,
    usePasskey = false,
  }: { resuming?: boolean; kind?: string; color?: string; create?: boolean; usePasskey?: boolean } = {},
): void {
  if (__BUILD_TARGET__ === 'solo') {
    const text = '이 파일은 혼자 플레이할 수 있어. 함께 하려면 동봉된 서버를 실행해.';
    game.notice(text);
    hooks.connectFailed?.(text);
    return;
  }
  if (location.hostname === 'land.decko.party' && !INVITE_PATTERN.test(room)) {
    const text = '마을 초대 링크나 32자리 코드를 확인해 줘.';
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
    game.passkeySession = undefined;
    game.guestToken = undefined;
    game.retryCount = 0;
    if (game.owner) game.state = game.soloState;
    game.owner = null;
    game.worldReady = false;
    game.worldState = null;
    game.clockSkew = 0;
    game.onlineSelf = null;
    game.actionPending.clear();
    game.peers.clear();
    game.roomMessages = [];
    game.activeRoom = '';
    game.useMap(game.soloState.map);
    game.setSlot(0);
  }

  const ws = new WebSocket(
    `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/village?room=${encodeURIComponent(room.toLowerCase())}`,
  );
  game.socket = ws;

  let failure = '';
  const expire = () => {
    if (game.socket !== ws) return;
    failure = '마을 응답을 기다리다 끊겼어. 다시 시도해 줘.';
    ws.close();
  };
  let deadline = window.setTimeout(expire, 9_000);
  let registrationTimer = 0;
  ws.onopen = () => {
    if (game.socket !== ws) return;
    if (usePasskey) game.send({ type: 'passkey-start', mode: 'sign-in' });
    else {
      const session = resuming ? game.passkeySession : undefined;
      const token = session ? undefined : (game.guestToken ?? game.roomTokens[game.tokenKey(room, name)]);
      game.send({ type: 'join', room, name, kind, color, create, token, session });
    }
  };

  const finishPasskey = async (mode: PasskeyMode, options: unknown) => {
    if (mode === 'sign-in') {
      clearTimeout(deadline);
      deadline = window.setTimeout(expire, 125_000);
    } else {
      window.clearTimeout(registrationTimer);
      registrationTimer = window.setTimeout(() => {
        if (game.socket === ws) hooks.passkeyStatus?.('등록 결과를 확인하지 못했어. 다시 시도해 줘.', false);
      }, 125_000);
      hooks.passkeyStatus?.('기기에서 패스키를 만들어 줘.', true);
    }
    try {
      const response = await passkeyProof(mode, options);
      if (game.socket === ws && ws.readyState === WebSocket.OPEN) game.send({ type: 'passkey-finish', response });
    } catch {
      if (game.socket !== ws || ws.readyState !== WebSocket.OPEN) return;
      const message = '패스키 인증이 완료되지 않았어. 다시 시도해 줘.';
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
    if (type === 'passkey-options' && (m.mode === 'register' || m.mode === 'sign-in')) {
      void finishPasskey(m.mode, m.options);
    } else if (type === 'passkey-saved' && game.onlineSelf) {
      clearTimeout(registrationTimer);
      game.onlineSelf.hasPasskey = true;
      // Replacement invalidates the previous reconnection credential.
      if (!game.guestToken && typeof m.session === 'string') game.passkeySession = m.session;
      hooks.passkeyStatus?.('패스키를 저장했어.', false);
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
        failure = '이 마을의 지도를 열 수 없어. 게임을 새로고침해 줘.';
        ws.close();
        return;
      }
      const oldPos = { ...game.p };
      const oldSlot = game.slot;
      const oldLayout = game.layout;
      // Solo and online profiles are separate saves; only the display settings carry over.
      if (!game.owner) {
        game.soloState = game.state;
        game.state = {
          ...defaultProfile(),
          time: game.soloState.time,
          weather: game.soloState.weather,
          lowMotion: game.soloState.lowMotion,
        };
      }
      game.owner = m.id as string;
      game.activeRoom = room;
      game.useMap(recipe.data);
      game.setSlot(m.slot as number);
      game.world(m.world as never);
      if (resuming && oldLayout === game.layout && oldSlot === game.slot && game.isClear(oldPos.x, oldPos.y))
        game.p = oldPos;
      game.netStatus = 'online';
      game.retryCount = 0;
      game.actionPending.clear();

      if (typeof m.token === 'string') {
        game.guestToken = m.token;
        game.saveRoomToken(room, name, m.token);
      }
      if (typeof m.session === 'string') game.passkeySession = m.session;
      const peers = (m.peers as Presence[] | undefined) ?? [];
      game.peers = new Map(peers.filter((a) => a.id !== game.owner).map((a) => [a.id, a as Peer]));
      game.roomMessages = (m.messages as ChatEntry[] | undefined) ?? [];
      if (!resuming) game.queued = 0;
      if (Number.isFinite(m.serverNow)) game.clockSkew = (m.serverNow as number) - Date.now();
      game.palette(m.self as SelfState);
      el('netState').textContent = '함께 플레이';
      hooks.drawLog();
      game.publish(true);
      const inArrival = game.arriving;
      hooks.closePanel();
      if (!inArrival && !resuming) hooks.entered?.();
      game.notice(`마을 ${room}에 들어왔어.`);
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
      peer.spoke = old?.spoke;
      game.peers.set(peer.id, peer);
    } else if (type === 'leave') game.peers.delete(m.id as string);
    else if (type === 'chat') {
      const entry = m as unknown as ChatEntry;
      game.roomMessages.push(entry);
      game.roomMessages = game.roomMessages.slice(-30);
      const peer = game.peers.get(entry.id);
      if (peer) peer.spoke = { text: entry.text, until: game.t + 4 };
      if (game.friendChat && !game.indoors) hooks.drawLog();
      else if (entry.id !== game.owner) game.queued++;
    } else if (type === 'error') {
      failure = (m.message as string) || '마을에 들어오지 못했어.';
      game.notice(failure);
      if (!game.owner) hooks.connectFailed?.(failure);
    }
  };

  ws.onerror = () => {
    if (game.socket !== ws) return;
    if (!game.owner && !resuming) failure = '서버에 연결하지 못했어. 마을 주소와 연결을 확인해 줘.';
  };

  ws.onclose = () => {
    window.clearTimeout(deadline);
    window.clearTimeout(registrationTimer);
    if (game.socket !== ws) return;
    game.socket = null;
    if (game.owner) hooks.passkeyStatus?.('', false);
    game.worldReady = false;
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
        game.notice('연결이 돌아오면 메뉴에서 마을에 다시 참가해 줘.');
      }
    } else {
      game.netStatus = 'solo';
      el('netState').textContent = '혼자 플레이';
      game.notice(failure || '마을에 들어가지 못했어.');
      hooks.connectFailed?.(failure || '마을에 들어가지 못했어.');
      hooks.drawLog();
    }
  };
}

export function leaveSpace(game: Game, hooks: NetHooks): void {
  clearTimeout(game.retryTimer);
  const ws = game.socket;
  game.socket = null;
  ws?.close();
  if (game.owner) game.state = game.soloState;
  game.owner = null;
  game.worldState = null;
  game.onlineSelf = null;
  game.passkeySession = undefined;
  game.guestToken = undefined;
  game.worldReady = false;
  game.clockSkew = 0;
  game.peers.clear();
  game.roomMessages = [];
  game.queued = 0;
  game.actionPending.clear();
  game.activeRoom = '';
  game.netStatus = 'solo';
  el('netState').textContent = '혼자 플레이';
  game.startSolo();
  game.save();
  hooks.drawLog();
  hooks.closePanel();
  hooks.entered?.();
  game.notice('혼자 보는 마을로 돌아왔어.');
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
  game.palette(m.self);
  if (m.message && (action !== 'rename' || game.modal !== 'profile')) game.notice(m.message);
  if (m.ok && action === 'tend' && op && index) game.tended(op, Number(index));
  if (action === 'rename') hooks.profileChanged?.(m.message ?? '', !!m.ok);
  if (m.ok && action === 'style' && game.modal === 'style') hooks.closePanel();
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
    if (distance(game.p, { x: m.x!, y: m.y! }) < 250) game.noteEvent(`${who}님이 인사했어.`);
  }
  if (action === 'place-pot') game.noteEvent(`${who}님이 집 앞에 화분을 놓았어.`);
}
