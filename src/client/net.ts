// Client side of the shared space: connect, rejoin with the saved token, and apply server messages.
import { INVITE_PATTERN } from '../shared/content';
import type { ChatEntry, Presence, SelfState } from '../shared/protocol';
import type { Point } from '../shared/village';
import type { Game, Peer } from './app';
import { el } from './ui/dom';
import { sharedLabel } from './world-library';

declare const __BUILD_TARGET__: 'web' | 'solo';

export interface NetHooks {
  /** Repaints the chat log after room history changes. */
  drawLog(): void;
  closePanel(): void;
  connectFailed?(message: string): void;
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
  { resuming = false, kind, color, title }: { resuming?: boolean; kind?: string; color?: string; title?: string } = {},
): void {
  if (__BUILD_TARGET__ === 'solo') {
    const text = '이 파일에서는 혼자 월드만 열 수 있어.';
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
  if (!resuming) game.retryCount = 0;
  const saved = game.library.shared(room);

  const ws = new WebSocket(
    `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/village?room=${encodeURIComponent(room.toLowerCase())}`,
  );
  game.socket = ws;

  let failure = '';
  const deadline = window.setTimeout(() => {
    if (game.socket !== ws) return;
    failure = '마을 응답을 기다리다 끊겼어. 다시 시도해 줘.';
    ws.close();
  }, 9_000);
  ws.onopen = () =>
    game.send({
      type: 'join',
      room,
      name,
      kind,
      color,
      title,
      create: title !== undefined,
      token: saved?.token,
      resume: !!saved || resuming,
    });

  ws.onmessage = (event) => {
    if (game.socket !== ws) return;
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(String(event.data)) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = m.type;
    if (type === 'welcome') {
      window.clearTimeout(deadline);
      const oldPos = { ...game.p };
      const oldSlot = game.slot;
      game.state = { ...game.freshState(), name };
      game.owner = m.id as string;
      game.activeRoom = room;
      game.netStatus = 'online';
      game.retryCount = 0;
      game.actionPending.clear();
      const peers = (m.peers as Presence[] | undefined) ?? [];
      game.peers = new Map(peers.filter((a) => a.id !== game.owner).map((a) => [a.id, a as Peer]));
      game.roomMessages = (m.messages as ChatEntry[] | undefined) ?? [];
      if (!resuming) game.queued = 0;
      if (Number.isFinite(m.serverNow)) game.clockSkew = (m.serverNow as number) - Date.now();
      game.world(m.world as never);
      game.setSlot(m.slot as number);
      if (resuming && oldSlot === game.slot && game.isClear(oldPos.x, oldPos.y)) game.p = oldPos;
      game.palette(m.self as SelfState);
      game.worldTitle = game.worldState?.title || sharedLabel(room);
      const persisted =
        typeof m.token === 'string' &&
        game.library.remember({
          mode: 'shared',
          id: room,
          title: game.worldTitle,
          name,
          token: m.token,
          founder: game.slot === 0,
        });
      el('netState').textContent = '멀티플레이 월드';
      hooks.drawLog();
      game.publish(true);
      hooks.closePanel();
      if (!resuming)
        game.notice(persisted ? `${game.worldTitle}에 들어왔어.` : '이 브라우저에 주민 정보를 저장하지 못했어.');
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
      if (game.friendChat && !game.state.start) hooks.drawLog();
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
    if (game.socket !== ws) return;
    game.worldReady = false;
    game.actionPending.clear();
    if (game.owner || resuming) {
      game.netStatus = 'reconnecting';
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
        game.notice('연결이 돌아오면 내 월드에서 다시 들어와 줘.');
      }
    } else {
      game.netStatus = 'solo';
      el('netState').textContent = '혼자 월드';
      game.notice(failure || '마을에 들어가지 못했어.');
      hooks.connectFailed?.(failure || '마을에 들어가지 못했어.');
      hooks.drawLog();
    }
  };
}

export function leaveWorld(game: Game): void {
  game.sync();
  game.save();
  clearTimeout(game.retryTimer);
  const ws = game.socket;
  game.socket = null;
  ws?.close();
  game.state = game.freshState();
  game.soloId = null;
  game.owner = null;
  game.worldState = null;
  game.onlineSelf = null;
  game.worldReady = false;
  game.worldTitle = '';
  game.homeSlots = [];
  game.clockSkew = 0;
  game.peers.clear();
  game.roomMessages = [];
  game.queued = 0;
  game.actionPending.clear();
  game.activeRoom = '';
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
  game.setSlot(0);
  game.notice('');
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
  if (m.message) game.notice(m.message);
  if (m.ok && action === 'tend' && op && index) game.tended(op, Number(index));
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
