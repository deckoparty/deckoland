// Authoritative village rules. Pure functions over the space and profile
// objects loaded from the Durable Object's SQLite storage.

import { AVATAR_COLOR_PATTERN, avatarColor } from '../shared/avatar';
import { CLIMB_NPC, CLIMB_REACH, CLIMB_REWARD, type ClimbTrack, climbRefusal, startClimbTrack } from '../shared/climb';
import {
  ACCESSORIES,
  type Accessory,
  COIN_EVERY_MS,
  COINS_PER_TICK,
  DECKO_KINDS,
  type DeckoKind,
  GROW_MS,
  NAME_MAX_LENGTH,
  POT_PRICE,
  STARTING_COINS,
} from '../shared/content';
import { farmAction } from '../shared/farm-action';
import { farmWeather } from '../shared/farm-weather';
import { type Catches, castLine, collectFish, type Fishing, reelLine } from '../shared/fishing';
import { needsPlacementSpace } from '../shared/furniture';
import { emptyGround, type GroundState } from '../shared/gardening';
import { ownsToolForAction } from '../shared/gear';
import { award, beginWalk, eat, endWalk, type Growth, isFood, MAX_STAT, newGrowth, viewGrowth } from '../shared/growth';
import type { HomeStyle } from '../shared/house-style';
import { settleIncome } from '../shared/income';
import { type Layout, loadLayout } from '../shared/layout';
import { hasIslandFinish, type MapRecipe } from '../shared/map-recipe';
import { canSpend, type Pocket, settlePocket, starterPocket } from '../shared/pocket';
import type { ActionResult, HomeView, Presence, SelfState, WorldState } from '../shared/protocol';
import { gatherKind } from '../shared/resources';
import { buyItem, purchaseMessage } from '../shared/shop';
import { ACTION_PLACES, HOME_SPOTS, PLOT_COUNT, POT_SPOTS, type Point } from '../shared/village';
import { legacyWalkable, type Walkable } from '../shared/walkable';
import type { SavedPasskey } from './passkeys';

export interface Receipt {
  id: string;
  ok: boolean;
  message: string;
}

export interface Profile extends Growth {
  /** Latest successful debits for recently active WebSocket actor IDs. */
  elevationDebits?: { actorId: string; sequence: number; from: number; to: number; x: number; y: number }[];
  /** Retained from old saves; never affects the current income or protocol. */
  career?: number;
  hash: string;
  account?: string;
  slot: number;
  name: string;
  passkey?: SavedPasskey;
  passkeySession?: { hash: string; until: number };
  kind: string;
  color: string;
  accessory: string;
  roof: string;
  homeStyle?: HomeStyle;
  decor: string;
  coins: number;
  bought: boolean;
  potted: boolean;
  harvest: number;
  fruit: number;
  fish: number;
  catches: Catches;
  pocket: Pocket;
  fishing: Fishing | null;
  focusStarted: number;
  busyUntil: number;
  paid: number;
  homePaidAt: number;
  receipts: Receipt[];
}

export interface Space {
  title: string;
  map?: MapRecipe;
  rev: number;
  plots: number[];
  ground: GroundState;
  profiles: Profile[];
  messages: { type: 'chat'; id: string; name: string; text: string }[];
}

/** A connected, joined player: their live socket state plus the persisted profile. */
export interface User {
  profile: Profile;
  player: {
    id: string;
    x?: number;
    y?: number;
    sleeping?: boolean;
    riding?: boolean;
    pet?: boolean;
    /** Up the acorn tree; the server's record of the climb (kept off the stored profile). */
    climb?: ClimbTrack;
    autoWorking?: boolean;
  };
}

export interface ActionOutcome {
  result: ActionResult;
  refreshPresence: boolean;
  publicChanged: boolean;
  effect: boolean;
}

export interface ActionInput {
  id: string;
  action: string;
  index?: unknown;
  rotation?: unknown;
  op?: unknown;
  x?: unknown;
  y?: unknown;
  kind?: unknown;
  color?: unknown;
  accessory?: unknown;
  roof?: unknown;
  decor?: unknown;
  name?: unknown;
  food?: unknown;
}

export function createProfile(hash: string, slot: number, name: string, purchaseOnly = false): Profile {
  return {
    hash,
    slot,
    name,
    kind: 'red',
    color: '',
    accessory: 'none',
    roof: 'original',
    decor: 'none',
    coins: STARTING_COINS,
    bought: false,
    potted: false,
    harvest: 0,
    fruit: 0,
    fish: 0,
    catches: {},
    pocket: starterPocket(purchaseOnly),
    fishing: null,
    focusStarted: 0,
    busyUntil: 0,
    paid: 0,
    ...newGrowth(),
    homePaidAt: 0,
    receipts: [],
  };
}

export function emptySpace(): Space {
  return {
    title: '',
    rev: 0,
    plots: Array<number>(PLOT_COUNT).fill(0),
    ground: emptyGround(),
    profiles: [],
    messages: [],
  };
}

export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .normalize('NFC')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control and bidi characters are stripped by design
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .trim();
  if (!s || [...s].length > max) return null;
  return s;
}

export function validPosition(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export function homeOption(v: unknown, fallback: string, allowColor = false): string {
  if (typeof v !== 'string') return fallback;
  const type = v.trim().toLowerCase();
  const ok = /^[a-z0-9_-]{1,20}$/.test(type) || (allowColor && /^#[a-f0-9]{6}$/.test(type));
  return ok ? type : fallback;
}

export function isBusy(profile: Profile, now: number): boolean {
  return profile.busyUntil > now;
}

export function isIndoors(user: User, now: number): boolean {
  return !!user.player.autoWorking || isBusy(user.profile, now);
}

export function selfState(profile: Profile, now: number, player?: User['player']): SelfState {
  const busy = isBusy(profile, now);
  return {
    name: profile.name,
    hasPasskey: !!profile.passkey,
    coins: profile.coins,
    ...(({ xp, affection, hunger }) => ({ xp, affection: Math.floor(affection), hunger: Math.floor(hunger) }))(
      viewGrowth(profile, now),
    ),
    bought: profile.bought,
    potted: profile.potted,
    harvest: profile.harvest,
    fruit: profile.fruit,
    fish: profile.fish,
    catches: profile.catches,
    fishing: profile.fishing,
    pocket: profile.pocket,
    busyUntil: busy ? profile.busyUntil : 0,
    focusStarted: busy ? profile.focusStarted : 0,
    ...(player?.autoWorking ? { autoWorking: true, homePaidAt: profile.homePaidAt } : {}),
    kind: profile.kind,
    color: avatarColor(profile.color, profile.kind),
    accessory: profile.accessory,
    roof: profile.roof,
    decor: profile.decor,
  };
}

export function worldState(space: Space, now: number): WorldState {
  const homes: HomeView[] = space.profiles.map((p) => ({
    slot: p.slot,
    name: p.name,
    roof: p.roof,
    ...(p.homeStyle && { homeStyle: p.homeStyle }),
    decor: p.decor,
    potted: p.potted,
    busy: isBusy(p, now),
    busyUntil: isBusy(p, now) ? p.busyUntil : 0,
  }));
  return { title: space.title, rev: space.rev, plots: [...space.plots], ground: space.ground, homes, serverNow: now };
}

export function presence(user: User, now: number): Presence {
  const { player, profile } = user;
  const busy = isIndoors(user, now);
  const base: Presence = {
    id: player.id,
    name: profile.name,
    slot: profile.slot,
    kind: profile.kind,
    color: avatarColor(profile.color, profile.kind),
    busy,
    accessory: profile.accessory,
    roof: profile.roof,
    decor: profile.decor,
  };
  // Indoor positions are never shared, regardless of how the Decko entered.
  if (player.autoWorking) base.autoWorking = true;
  if (!busy && player.x != null && player.y != null) {
    base.x = player.x;
    base.y = player.y;
    if (player.sleeping) base.sleeping = true;
    if (player.riding) base.riding = true;
    if (player.pet) base.pet = true;
    if (player.climb) base.climb = { x: player.climb.x, y: player.climb.y };
  }
  return base;
}

/** Settles coins earned so far. Returns true when coins changed or the session fully ended. */
export function closeFocus(profile: Profile, now: number, force = false): boolean {
  if (!profile.busyUntil) return false;
  const before = profile.coins;
  const earned =
    Math.floor(Math.max(0, Math.min(now, profile.busyUntil) - profile.focusStarted) / COIN_EVERY_MS) * COINS_PER_TICK;
  if (earned > profile.paid) {
    profile.coins += earned - profile.paid;
    profile.paid = earned;
  }
  if (force || now >= profile.busyUntil) {
    profile.busyUntil = 0;
    profile.focusStarted = 0;
    profile.paid = 0;
    return true;
  }
  return before !== profile.coins;
}

export function settleHome(profile: Profile, now: number): boolean {
  const next = settleIncome(profile, profile.homePaidAt, now);
  if (next === profile.homePaidAt) return false;
  profile.homePaidAt = next;
  return true;
}

/** Puts the player back at their own front door. */
export function setDoor(user: User, { arrival }: Walkable = legacyWalkable): void {
  const spot = arrival(HOME_SPOTS[user.profile.slot] ?? HOME_SPOTS[0]!);
  user.player.x = spot.x;
  user.player.y = spot.y;
  delete user.player.sleeping;
  delete user.player.riding;
  delete user.player.climb;
}

function inRange(user: User, spot: Point, radius: number): boolean {
  const { x, y } = user.player;
  return (
    x != null && y != null && Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x - spot.x, y - spot.y) <= radius
  );
}

export function applyAction(
  user: User,
  space: Space,
  m: ActionInput,
  now: number,
  occupants: Point[] = [],
  { walking, garden }: Layout = loadLayout(space.map),
): ActionOutcome {
  const { profile } = user;
  const expired = profile.busyUntil > 0 && now >= profile.busyUntil;
  closeFocus(profile, now);
  if (user.player.autoWorking) settleHome(profile, now);
  if (expired) setDoor(user, walking);

  const busy = isBusy(profile, now);
  let ok = false;
  let message = '지금은 할 수 없는 행동이에요.';
  let publicChanged = expired;
  let refreshPresence = expired;
  let effect = false;
  const mark = (text: string, show = false, update = false, fx = false) => {
    ok = true;
    message = text;
    publicChanged ||= show;
    refreshPresence ||= update;
    effect = fx;
  };

  if (
    user.player.autoWorking &&
    !['auto-work-stop', 'focus-stop', 'walk-start', 'walk-end', 'rename'].includes(m.action)
  ) {
    message = '밖으로 나간 뒤 할 수 있어요.';
  } else if (busy && m.action !== 'focus-stop' && m.action !== 'rename') {
    message = '밖으로 나간 뒤 할 수 있어요.';
  } else {
    switch (m.action) {
      case 'rename': {
        const name = cleanText(m.name, NAME_MAX_LENGTH);
        if (!name) {
          message = `이름을 1~${NAME_MAX_LENGTH}자로 적어 주세요.`;
          break;
        }
        const changed = profile.name !== name;
        profile.name = name;
        mark('이름을 바꿨어요.', changed, changed);
        break;
      }
      case 'cast': {
        if (hasIslandFinish(space.map) && !ownsToolForAction(profile.pocket, 'cast')) {
          message = '낚싯대가 필요해요.';
          break;
        }
        const { x, y } = user.player;
        const line =
          x == null || y == null || typeof m.x !== 'number' || typeof m.y !== 'number'
            ? null
            : castLine({ x, y }, { x: m.x, y: m.y }, now, walking);
        if (!line) {
          message = '물가에서 낚싯대를 던져야 해요.';
          break;
        }
        if (profile.fishing && now <= profile.fishing.until) {
          message = '이미 낚싯줄을 던졌어요.';
          break;
        }
        profile.fishing = line;
        mark('');
        break;
      }
      case 'reel': {
        if (hasIslandFinish(space.map) && !ownsToolForAction(profile.pocket, 'reel')) {
          message = '낚싯대가 필요해요.';
          break;
        }
        const { x, y } = user.player;
        const line = profile.fishing;
        profile.fishing = null;
        if (x != null && y != null && line && reelLine({ x, y }, line, now, walking)) {
          const text = collectFish(profile, line);
          award(profile, 'fish', now);
          mark(text);
        } else message = '물고기를 놓쳤어요.';
        break;
      }
      case 'cancel-fishing':
        profile.fishing = null;
        mark('');
        break;
      case 'farm': {
        const { x, y } = user.player;
        if (x == null || y == null || !walking.clear(x, y) || garden.blockedByObject(space.ground, x, y)) break;
        const outcome = farmAction(
          garden,
          space.ground,
          profile.pocket,
          { x, y },
          profile.slot,
          now,
          farmWeather,
          m.op,
          m.index,
          m.kind,
        );
        if (outcome.ok) {
          if (m.op === 'reap') profile.harvest++;
          mark(outcome.message, true);
        } else message = outcome.message;
        break;
      }
      case 'tend': {
        if (typeof m.op !== 'string') break;
        if (m.op === 'place-outdoor' || m.op === 'lift-outdoor') {
          const { x, y } = user.player;
          if (x == null || y == null) break;
          const result = garden.tendOutdoor(
            space.ground,
            profile.pocket,
            { x, y },
            String(profile.slot),
            m.op,
            m.index,
            m.kind,
            m.rotation,
            occupants,
          );
          if (result.ok) mark(result.message, true);
          else message = result.message;
          break;
        }
        const resource = gatherKind(m.op);
        if (!canSpend(profile.pocket, m.op)) {
          message = resource ? '가방이 꽉 찼어요.' : '가방에 필요한 물건이 없어요.';
          break;
        }
        if ((resource || hasIslandFinish(space.map)) && !ownsToolForAction(profile.pocket, m.op)) {
          message =
            resource === 'stone'
              ? '곡괭이가 필요해요.'
              : resource === 'wood'
                ? '도끼가 필요해요.'
                : '가방에 필요한 물건이 없어요.';
          break;
        }
        if (needsPlacementSpace(m.op) && typeof m.index === 'number') {
          const at = garden.actionSpot(m.index);
          if (at && occupants.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 29)) {
            message = '다른 덱코가 비켜나면 놓을 수 있어요.';
            break;
          }
        }
        const { x, y } = user.player;
        const text = x == null || y == null ? null : garden.tendGround(space.ground, { x, y }, m.op, m.index, now);
        if (!text) {
          message =
            resource && typeof m.index === 'number' && garden.resourceReadyAt(space.ground, m.index, resource) > now
              ? resource === 'stone'
                ? '잠시 뒤에 이 바위에서 다시 캘 수 있어요.'
                : '목재가 다시 자라기까지 조금 기다려요.'
              : '그 자리는 가꿀 수 없거나, 이미 달라졌어요.';
          break;
        }
        settlePocket(profile.pocket, m.op);
        if (m.op === 'fruit') {
          profile.fruit++;
          award(profile, 'fruit', now);
        }
        if (m.op === 'reap') {
          profile.harvest++;
          award(profile, 'harvest', now);
        }
        mark(text, true);
        break;
      }
      case 'plant':
      case 'harvest': {
        if (hasIslandFinish(space.map) && !ownsToolForAction(profile.pocket, m.action === 'plant' ? 'sow' : 'reap')) {
          message = '괭이가 필요해요.';
          break;
        }
        const i = m.index;
        if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= PLOT_COUNT) {
          message = '이 텃밭 칸은 사용할 수 없어요.';
          break;
        }
        if (!inRange(user, ACTION_PLACES.farm, 185)) {
          message = '텃밭에 가까이 가야 해요.';
          break;
        }
        const stamp = space.plots[i];
        if (m.action === 'plant') {
          if (stamp) {
            message = '이미 씨앗이 심겨 있어요.';
            break;
          }
          space.plots[i] = now;
          mark('공동 텃밭에 씨앗을 심었어요.', true, false, true);
        } else {
          if (!stamp || now - stamp < GROW_MS) {
            message = '아직 수확할 수 없어요.';
            break;
          }
          space.plots[i] = 0;
          profile.harvest++;
          award(profile, 'harvest', now);
          mark('공동 텃밭에서 수확했어요!', true, false, true);
        }
        break;
      }
      case 'home-enter':
      case 'focus-start': // Compatibility with clients open before the rollout.
      case 'auto-work-start': {
        const door = walking.arrival(HOME_SPOTS[profile.slot] ?? HOME_SPOTS[0]!);
        const reach = m.action === 'auto-work-start' ? 24 : 65;
        if (!inRange(user, door, reach)) {
          message = '집 앞에 서면 들어갈 수 있어요.';
          break;
        }
        profile.fishing = null;
        profile.homePaidAt = now;
        user.player.autoWorking = true;
        delete user.player.sleeping;
        delete user.player.riding;
        delete user.player.climb;
        delete user.player.x;
        delete user.player.y;
        mark('', false, true);
        break;
      }
      case 'auto-work-stop':
      case 'focus-stop':
        if (!user.player.autoWorking && !busy && !expired) {
          message = '지금은 집에 있지 않아요.';
          break;
        }
        closeFocus(profile, now, true);
        profile.homePaidAt = 0;
        delete user.player.autoWorking;
        setDoor(user, walking);
        mark('', false, true);
        break;
      case 'eat': {
        const food = m.food;
        if (!isFood(food)) {
          message = '먹을 수 없는 물건이에요.';
          break;
        }
        if (profile[food] <= 0) {
          message = '먹을 게 없어요.';
          break;
        }
        const filled = eat(profile, food, now);
        if (filled <= 0) {
          message = '배가 불러서 더 먹을 수 없어요.';
          break;
        }
        profile[food]--;
        mark(`맛있게 먹었어요. 포만감 ${Math.floor(profile.hunger)} / ${MAX_STAT}`);
        break;
      }
      case 'walk-start':
      case 'walk-end': {
        if (!user.player.autoWorking) {
          message = '집에 있을 때 산책을 시작하고 끝낼 수 있어요.';
          break;
        }
        if (m.action === 'walk-start') {
          beginWalk(profile, now);
          mark('');
        } else {
          const done = endWalk(profile, now);
          mark(done ? `${done.minutes}분 산책했어요. 경험치 +${done.xp}` : '');
        }
        break;
      }
      case 'buy-pot': {
        if (!inRange(user, ACTION_PLACES.shop, 95)) {
          message = '상점에서 살 수 있어요.';
          break;
        }
        if (profile.bought || profile.potted) {
          message = '이미 화분을 갖고 있어요.';
          break;
        }
        if (profile.coins < POT_PRICE) {
          message = `화분을 사려면 ${POT_PRICE}코인이 필요해요.`;
          break;
        }
        profile.coins -= POT_PRICE;
        profile.bought = true;
        mark('화분을 샀어요. 집 앞에 놓을 수 있어요.');
        break;
      }
      case 'buy': {
        if (!inRange(user, ACTION_PLACES.shop, 95)) {
          message = '상점에서 살 수 있어요.';
          break;
        }
        const sale = buyItem(profile, m.op, hasIslandFinish(space.map), now);
        if (!sale.ok) {
          message = sale.message;
          break;
        }
        mark(purchaseMessage(sale.item));
        break;
      }
      case 'place-pot': {
        const spot = POT_SPOTS[profile.slot] ?? POT_SPOTS[0]!;
        if (!inRange(user, spot, 95)) {
          message = '내 집 화분 자리로 가야 해요.';
          break;
        }
        if (!profile.bought || profile.potted) {
          message = '놓을 화분이 없어요.';
          break;
        }
        profile.bought = false;
        profile.potted = true;
        mark('내 집 앞에 화분을 놓았어요.', true);
        break;
      }
      case 'style': {
        const before = [
          profile.kind,
          avatarColor(profile.color, profile.kind),
          profile.accessory,
          profile.roof,
          profile.decor,
        ];
        const oldColor = avatarColor(profile.color, profile.kind);
        if (typeof m.kind === 'string' && (DECKO_KINDS as readonly string[]).includes(m.kind))
          profile.kind = m.kind as DeckoKind;
        profile.color =
          typeof m.color === 'string' && AVATAR_COLOR_PATTERN.test(m.color) ? m.color.toLowerCase() : oldColor;
        if (typeof m.accessory === 'string' && (ACCESSORIES as readonly string[]).includes(m.accessory)) {
          profile.accessory = m.accessory as Accessory;
        }
        profile.roof = homeOption(m.roof, profile.roof, true);
        profile.decor = homeOption(m.decor, profile.decor);
        const after = [profile.kind, profile.color, profile.accessory, profile.roof, profile.decor];
        const changed = after.some((v, i) => v !== before[i]);
        mark('꾸미기를 저장했어요.', changed, changed);
        break;
      }
      case 'climb-start':
        if (!inRange(user, CLIMB_NPC, CLIMB_REACH)) {
          message = '다람이 옆에 서면 나무에 오를 수 있어요.';
          break;
        }
        profile.fishing = null;
        delete user.player.riding;
        user.player.climb = startClimbTrack(now);
        mark('', false, true);
        break;
      case 'climb-finish': {
        const refusal = climbRefusal(user.player.climb, now);
        delete user.player.climb;
        refreshPresence = true;
        if (refusal) {
          message = refusal;
          break;
        }
        profile.coins += CLIMB_REWARD;
        const gain = award(profile, 'climb', now);
        const level = gain.levelUp ? ` 레벨 ${gain.levelUp}이 됐어요!` : '';
        mark(`황금 도토리에 닿았어요! ${CLIMB_REWARD}코인과 경험치 ${gain.xp}을 받았어요.${level}`, false, true, true);
        break;
      }
      case 'wave':
        if (user.player.x == null || !Number.isFinite(user.player.x)) break;
        mark('손을 흔들었어요.', false, false, true);
        break;
    }
  }

  const result: Receipt = { id: m.id, ok, message };
  profile.receipts = [...profile.receipts.slice(-63), result];
  if (publicChanged) space.rev++;
  return { result, refreshPresence, publicChanged, effect };
}
