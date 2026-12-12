import { ownsTool, ownsToolForAction } from '../shared/gear';
import { DEFAULT_HOME_STYLE, type HomeStyle, readHomeStyle } from '../shared/house-style';
import { gatherKind, type Resource } from '../shared/resources';
import type { ToolGesture } from './render/held-tool-art';

// Game state and rules that run in the browser: solo play, plus the client side of a shared space.
// Rendering reads this object. Shared state travels via net.ts and private saves via cloud-slot.ts.

import { CLIMB_NPC, CLIMB_REWARD, type ClimbRun, createClimbRun } from '../shared/climb';
import {
  COIN_EVERY_MS,
  COINS_PER_TICK,
  FOCUS_MS,
  IDLE_SLEEP_MS,
  IDLE_WALK_HOME_MS,
  POT_PRICE,
  STARTING_COINS,
  WORLD_TITLE_MAX_LENGTH,
} from '../shared/content';
import { createElevationMovement, elevationOf } from '../shared/elevation-movement';
import { applyElevationMove } from '../shared/elevation-traversal';
import { type FarmOp, farmAction } from '../shared/farm-action';
import { farmWeather } from '../shared/farm-weather';
import { CROPS, type CropId, farmStatus } from '../shared/farming';
import {
  CAST_RANGE,
  type Catches,
  canCast,
  castLine,
  catchesSchema,
  collectFish,
  FISH,
  type FishId,
  type Fishing,
  fishingPhase,
  reelLine,
} from '../shared/fishing';
import { needsPlacementSpace } from '../shared/furniture';
import {
  cellAt,
  cellCenter,
  emptyGround,
  expandLegacyBeds,
  type GroundState,
  type LandAction,
  outdoorAt,
  REACH,
  type Tool,
  treeObject,
} from '../shared/gardening';
import { CELL_H, CELL_W } from '../shared/grid';
import {
  award,
  beginWalk,
  eat,
  endWalk,
  type Food,
  type Growth,
  loadGrowth,
  MAX_STAT,
  newGrowth,
  viewGrowth,
} from '../shared/growth';
import { createHutRun, HUT_DOOR, HUT_REWARD, type HutRun } from '../shared/hut';
import { INCOME_MINUTE_MS, retainedCareer, settleIncome } from '../shared/income';
import { HARBOR } from '../shared/island';
import type { TimeSetting } from '../shared/island-sky';
import { loadLayout } from '../shared/layout';
import { houseMailbox, MAIL_REACH } from '../shared/mail';
import {
  CURRENT_ISLAND_VERSION,
  hasIslandFinish,
  type MapRecipe,
  newMapRecipe,
  upgradeMap,
} from '../shared/map-recipe';
import { createNpc, NPC_DECKOS, NPC_HOME_SLOTS, type NpcState, stepNpc } from '../shared/npc-deckos';
import { type OutdoorId, type OutdoorRotation, outdoorPlacementCells, outdoorSpec } from '../shared/outdoor-catalog';
import { canSpend, keepExistingTools, type Pocket, settlePocket, starterPocket } from '../shared/pocket';
import type { ChatEntry, Presence, SelfState, WorldState } from '../shared/protocol';
import { islandDay, islandSeason, SEASON_NAMES, type Season, type SeasonSetting, validSeason } from '../shared/seasons';
import { buyItem, purchaseMessage } from '../shared/shop';
import type { CloudSave } from '../shared/solo-cloud';
import { type Point, villageMap } from '../shared/village';
import { houseBlocked } from '../shared/walkable';
import { offlineAccount } from './account';
import { Sound } from './audio';
import { ButterflyWalk, WINGS } from './butterfly-walk';
import { CloudSlot } from './cloud-slot';
import { movementPoint, movementTurns } from './movement';
import { previewPrefix } from './preview-mode';
import { readSolo, type SoloSave } from './solo-save';
import { el } from './ui/dom';
import { plan } from './world';
import {
  type Identity,
  LEGACY_SOLO,
  loadObject,
  newWorldId,
  storeObject,
  VIEW_KEY,
  WorldLibrary,
} from './world-library';

const PET_KEY = `${VIEW_KEY}-pet`;

export type NetStatus = 'solo' | 'connecting' | 'online' | 'reconnecting';
export type ModalName =
  | 'menu'
  | 'style'
  | 'settings'
  | 'residents'
  | 'share'
  | 'bag'
  | 'journal'
  | 'apps'
  | 'dex'
  | 'map'
  | 'profile'
  | 'forecast'
  | 'harbor'
  | 'shop'
  | 'mail';
export type ActionKey =
  | 'rename'
  | 'climb-start'
  | 'climb-finish'
  | 'home-enter'
  | 'eat'
  | 'walk-start'
  | 'walk-end'
  | 'focus-stop'
  | 'auto-work-start'
  | 'auto-work-stop'
  | 'buy-pot'
  | 'buy'
  | 'place-pot'
  | 'tend'
  | 'farm'
  | 'style'
  | 'wave'
  | 'cast'
  | 'reel'
  | 'cancel-fishing';

export interface SoloMessage {
  who: string;
  name?: string;
  sentAt?: number;
  text: string;
}

/** The player's own profile, as saved in this browser for solo play. */
export interface Profile extends Identity, Growth {
  /** Historical solo data only; never used to calculate income. */
  career?: number;
  map?: MapRecipe;
  coins: number;
  /** Legacy focus state; only old saves and the old wire format use these. */
  start: number;
  paid: number;
  potted: boolean;
  bought: boolean;
  harvest: number;
  fruit: number;
  fish: number;
  catches: Catches;
  fishing: Fishing | null;
  pocket: Pocket;
  ground: GroundState;
  messages: SoloMessage[];
  accessory: string;
  roof: string;
  homeStyle?: HomeStyle;
  decor: string;
  weather: 'auto' | 'clear' | 'rain' | 'snow';
  season: SeasonSetting;
  time: TimeSetting;
  lowMotion: boolean;
  cameraRange: 'near' | 'wide';
}

export interface StyleDraft {
  kind: string;
  color: string;
  accessory: string;
  roof: string;
  decor: string;
}

export interface Peer extends Presence {
  drawX?: number;
  drawY?: number;
  spoke?: { text: string; until: number };
}

export interface Fx {
  x: number;
  y: number;
  dx: number;
  dy: number;
  life: number;
  duration: number;
  kind: 'water' | 'bloom' | Resource;
}

export interface Place extends Point {
  label?: string;
}

export const defaultProfile = (): Profile => ({
  name: '',
  coins: STARTING_COINS,
  start: 0,
  paid: 0,
  ...newGrowth(),
  potted: false,
  bought: false,
  harvest: 0,
  fruit: 0,
  fish: 0,
  catches: {},
  fishing: null,
  pocket: starterPocket(),
  ground: emptyGround(),
  messages: [],
  kind: 'red',
  color: '',
  accessory: 'none',
  roof: 'original',
  decor: 'none',
  weather: 'auto',
  season: 'auto',
  time: 'auto',
  lowMotion: false,
  cameraRange: 'near',
});

function viewSettings(raw: Record<string, unknown>) {
  const { time, weather, season, lowMotion, cameraRange } = raw;
  return {
    ...((time === 'auto' ||
      time === 'dawn' ||
      time === 'morning' ||
      time === 'day' ||
      time === 'evening' ||
      time === 'night' ||
      time === 'midnight') && { time }),
    ...(validSeason(season) && { season }),
    ...((weather === 'auto' || weather === 'clear' || weather === 'rain' || weather === 'snow') && { weather }),
    ...(typeof lowMotion === 'boolean' && { lowMotion }),
    ...((cameraRange === 'near' || cameraRange === 'wide') && { cameraRange }),
  } satisfies Partial<Profile>;
}

export class Game {
  readonly library = new WorldLibrary();
  private view = { ...viewSettings(loadObject(LEGACY_SOLO)), ...viewSettings(loadObject(VIEW_KEY)) };
  state: Profile = this.freshState();
  layout = loadLayout();
  farmSelection: { op: FarmOp; crop?: CropId } | null = null;
  outdoorMode: { id: OutdoorId | null; rotation: OutdoorRotation; index: number | null } | null = null;
  private soloWorldId: string | null = null;
  private saveSolo?: SoloSave;
  private localIssue = '';
  cloud?: CloudSlot;
  get saveIssue() {
    return this.cloud?.issue ?? this.localIssue;
  }

  get soloId(): string | null {
    return this.soloWorldId;
  }
  worldTitle = '';
  homeSlots: readonly number[] = [];
  /** The title-screen friends who live in the solo village (empty in shared villages). */
  npcs: NpcState[] = [];
  slot = 0;
  /** My player id inside the shared space, or null while solo. */
  owner: string | null = null;
  socket: WebSocket | null = null;
  peers = new Map<string, Peer>();
  roomMessages: ChatEntry[] = [];
  spoke?: Peer['spoke'];
  queued = 0;
  sentAt = 0;
  lastPacket = '';
  moveTrail: Point[] = [];
  draft: StyleDraft | null = null;
  modal: ModalName | null = null;
  composing = false;
  arriving = false;
  activeRoom = '';
  /** Foot position in world pixels. */
  p: Point = { x: 468, y: 472 };
  route: Point[] = [];
  target: { goal: Place; action: (() => void) | null; started: number } | null = null;
  readonly butterflies = new ButterflyWalk();
  private walkKey = '';
  harvestBeat?: { at: number; point: Point; op: string; fruit?: 'apple' | 'orange' };
  idle: 'awake' | 'sleeping' | 'going-home' = 'awake';
  /** On my cart in this world; a live-only state that never goes into saves. */
  riding = false;
  /** The chameleon stays home when I put it away; remembered on this device. */
  petAway = loadObject(PET_KEY).away === true;
  /** The snake-hut chase while I am inside it (solo only, never saved). */
  hut: HutRun | null = null;
  /** The acorn tree climb while I am on it (never saved). */
  climb: ClimbRun | null = null;
  autoWorking = false;
  private homePaidAt = 0;
  private idleSince = performance.now();
  friendChat = false;
  tool: Tool = 'hand';
  heading: Point = { x: 0, y: 1 };
  private elevationSequence = 0;
  jumpPending = false;
  hopVisual?: { from: Point; to: Point; at: number };
  private jumpRetry = 0;
  /** Seconds since the scene started; drives animation. */
  t = 0;
  toastUntil = 0;
  walked = false;
  restAt = -Infinity;
  vx = 0;
  vy = 0;
  fx: Fx[] = [];

  netStatus: NetStatus = 'solo';
  retryCount = 0;
  retryTimer = 0;
  roomName = '';
  profileName = '';
  guestToken?: string;
  passkeySession?: string;
  account = offlineAccount;
  get accountLabel() {
    return this.account.provider === 'decko' ? `Decko Party 계정 · ${this.account.scope?.slice(0, 8)}` : 'Google 계정';
  }
  accountJoined = false;
  accountLinked = false;
  worldState: (WorldState & { serverNow?: number }) | null = null;
  onlineSelf: SelfState | null = null;
  clockSkew = 0;
  netTimer = 0;
  actionNo = 0;
  /** Action id per pending key ("plant:3"), so slow replies do not duplicate. */
  actionPending = new Map<string, string>();
  movePad: Point | null = null;
  waveEnds = 0;
  lastWave = 0;
  spaceEvents: { msg: string; expires: number }[] = [];
  worldReady = false;
  places: Record<string, Place> = {};
  harborAction: (() => void) | null = null;
  /** Opens the shop counter (hud.ts); acting at the shop door goes in instead of buying one thing. */
  shopAction: (() => void) | null = null;
  /** What Dami is saying in its speech bubble, or null when it is quiet. */
  squirrelTalk: 'ask' | 'rules' | 'solo' | null = null;
  mailAction: ((slot: number | null, dropbox?: number) => void) | null = null;
  unreadLetters = 0;
  readonly sound = new Sound();

  constructor() {
    this.refreshPlaces();
  }

  private refreshPlaces(): void {
    for (const [name, place] of Object.entries(this.layout.terrain.places)) this.places[name] = { ...place };
    this.places.home = { ...this.homePlace(this.slot), label: '내 집' };
    this.places.pot = { ...this.potPlace(this.slot), label: '화분 자리' };
    this.places.harbor = { ...HARBOR, label: '선착장' };
    this.places.hut = { ...HUT_DOOR, label: '뱀 오두막' };
    this.places.climb = { ...CLIMB_NPC, label: '도토리나무' };
    this.places.farm!.label = '들판';
    this.places.trail!.label = '과수원';
    this.places.shop!.label = '상점';
    this.places.plaza!.label = '광장';
    delete this.places.mail; // Legacy map marker; mailboxes only appear when placed from the bag.
    delete this.places.bench;
    delete this.places.picnic;
  }

  freshState(): Profile {
    return { ...defaultProfile(), ...this.view };
  }

  useMap(recipe?: MapRecipe): void {
    const next = loadLayout(recipe, this.layout);
    if (next === this.layout) return;
    this.layout = next;
    this.farmSelection = null;
    this.cancelOutdoor();
    this.refreshPlaces();
    this.fx = [];
    this.fishingReel = undefined;
    this.toolGesture = undefined;
    this.hopVisual = undefined;
  }

  openSolo(
    id: string,
    title: string,
    identity?: Identity & { accessory?: string; homeStyle?: HomeStyle },
    island?: MapRecipe,
    mode: 'resume' | 'fixture' | { scope: string; initial?: CloudSave } = 'resume',
  ): boolean {
    const slot = typeof mode === 'string' ? readSolo(id, identity ? 'create' : mode) : null;
    if (typeof mode === 'string' && !slot) return false;
    const data: NonNullable<ReturnType<typeof readSolo>>['data'] =
      typeof mode === 'string' ? slot!.data : (mode.initial?.data ?? {});
    this.spoke = undefined;
    this.riding = false;
    this.hut = null;
    this.climb = null;
    this.squirrelTalk = null;
    this.farmSelection = null;
    this.cancelOutdoor();
    const { ground, plots, pocket, messages, map: previous, career, ...other } = data;
    const historic = retainedCareer(career);
    const isExisting = !identity && (previous !== undefined || Object.keys(other).length > 0 || !!ground || !!plots);
    const upgrade = isExisting && !hasIslandFinish(previous) && __UPGRADE_SAVED_ISLANDS__;
    const recipe = identity
      ? (island ?? newMapRecipe(CURRENT_ISLAND_VERSION))
      : upgrade
        ? upgradeMap(previous)
        : previous;
    const inventory = pocket ?? starterPocket(hasIslandFinish(recipe) && !upgrade);
    this.state = {
      ...defaultProfile(),
      ...other,
      ...this.view,
      ...identity,
      homeStyle: identity ? (readHomeStyle(identity.homeStyle) ?? DEFAULT_HOME_STYLE) : readHomeStyle(other.homeStyle),
      map: recipe,
      season: this.view.season ?? (validSeason(other.season) ? other.season : 'auto'),
      ...loadGrowth(other),
      ...(historic !== undefined && { career: historic }),
      fishing: null,
      catches: catchesSchema.parse(other.catches),
      messages: Array.isArray(messages) ? messages.filter((m) => m?.who === '나' && typeof m.text === 'string') : [],
      pocket: upgrade ? keepExistingTools(inventory) : inventory,
      ground: ground ?? expandLegacyBeds(plots),
    };
    this.latestCatch = undefined;
    this.saveSolo = slot?.save;
    this.cloud = typeof mode === 'string' ? undefined : new CloudSlot(mode.scope, id, mode.initial);
    this.localIssue = '';
    this.soloWorldId = id;
    this.worldTitle = title;
    this.homeSlots = [0];
    this.useMap(this.state.map);
    this.npcs = [];
    this.spawnNpcs();
    if (this.gearMode) this.tool = 'hand';
    this.setSlot(0);
    // One-time recovery for the former solo timer. No offline earnings for new rooms.
    const start = this.state.start;
    if (typeof start === 'number' && start > 0) {
      const elapsed = Math.max(0, Math.min(Date.now() - start, FOCUS_MS));
      const total = Math.floor(elapsed / COIN_EVERY_MS) * COINS_PER_TICK;
      this.state.coins += Math.max(0, total - (Number(this.state.paid) || 0));
    }
    this.state.start = 0;
    this.state.paid = 0;
    this.save();
    return true;
  }

  homeStyleAt(slot: number): HomeStyle | undefined {
    if (this.netStatus === 'solo') return slot === this.slot ? this.state.homeStyle : undefined;
    return this.worldState?.homes.find((home) => home.slot === slot)?.homeStyle;
  }

  homePlace(slot: number): Point {
    const home = villageMap.homes[slot] ?? villageMap.homes[0]!;
    return { x: home.door.x, y: home.door.y };
  }

  potPlace(slot: number): Point {
    const home = villageMap.homes[slot] ?? villageMap.homes[0]!;
    return { x: home.decor.x + 18, y: home.door.y };
  }

  acceptSharedSession(room: string, owner: string, name: string, map: MapRecipe | undefined, resuming: boolean): void {
    this.closeSoloSession();
    this.state = { ...this.freshState(), name, map };
    this.owner = owner;
    this.worldState = null;
    if (!resuming || this.activeRoom !== room) {
      this.latestCatch = undefined;
      this.homeSlots = [];
    }
    this.activeRoom = room;
    this.useMap(map);
  }

  closeSoloSession(): void {
    if (this.soloWorldId === null) return;
    this.soloWorldId = null;
    this.saveSolo = undefined;
    this.cloud = undefined;
    this.localIssue = '';
    this.npcs = [];
    this.squirrelTalk = null;
    this.farmSelection = null;
    this.cancelOutdoor();
    this.tool = 'hand';
  }

  save(): boolean {
    if (this.cloud) this.cloud.save(this.state, this.worldTitle);
    else if (!this.owner && this.saveSolo) this.localIssue = this.saveSolo(this.state, this.worldTitle, this.library);
    return !this.saveIssue;
  }

  copyToAccount(): boolean {
    if (!this.soloId || this.cloud || !this.account.scope || !this.save()) return false;
    this.soloWorldId = newWorldId();
    this.cloud = new CloudSlot(this.account.scope, this.soloWorldId);
    this.restoreButterflies();
    this.saveSolo = undefined;
    return this.save();
  }

  keepLocalCopy(): boolean {
    if (!this.cloud || this.cloud.busy) return false;
    const id = newWorldId();
    const slot = readSolo(id, 'create');
    const suffix = ' (사본)';
    const title = `${this.worldTitle.slice(0, WORLD_TITLE_MAX_LENGTH - suffix.length).replace(/[\uD800-\uDBFF]$/, '')}${suffix}`;
    if (!slot || slot.save(this.state, title, this.library)) return false;
    this.soloWorldId = id;
    this.restoreButterflies();
    this.worldTitle = title;
    this.saveSolo = slot.save;
    this.cloud = undefined;
    this.localIssue = '';
    return true;
  }

  renameSolo(name: string): string {
    this.state.name = name;
    return this.save() ? '이름을 바꿨어요.' : '아직 이름을 저장하지 못했어요.';
  }

  saveView(): void {
    this.view = viewSettings({ ...this.state });
    storeObject(VIEW_KEY, this.view);
    this.save();
  }

  get indoors(): boolean {
    return !!this.state.start || this.autoWorking;
  }

  get ownsCart(): boolean {
    return this.state.pocket.carts > 0;
  }

  /** Riding needs my own cart, the open village and an awake Decko. */
  get canRide(): boolean {
    return this.ownsCart && !this.arriving && !this.indoors && !this.hut && !this.climb && this.idle === 'awake';
  }

  get ownsPet(): boolean {
    return this.state.pocket.chameleons > 0;
  }

  /** The chameleon rides on my head whenever I own it and have not put it away. */
  get petShown(): boolean {
    return this.ownsPet && !this.petAway;
  }

  togglePet(): void {
    if (this.modal || this.arriving) return;
    if (!this.ownsPet) return void this.notice('상점에서 아기 카멜레온을 데려오면 함께 다닐 수 있어요.');
    this.petAway = !this.petAway;
    storeObject(PET_KEY, { away: this.petAway });
    this.notice(this.petAway ? '아기 카멜레온이 가방에서 쉬어요.' : '아기 카멜레온이 머리에 올라탔어요.');
    this.publish(true);
  }

  toggleCart(): void {
    if (this.modal || this.arriving || this.indoors) return;
    if (this.hut) return void this.notice('오두막 안에서는 수레를 탈 수 없어요.');
    if (this.climb) return void this.notice('나무를 오르는 동안에는 수레를 탈 수 없어요.');
    if (!this.ownsCart) return void this.notice('상점에서 수레를 사면 탈 수 있어요.');
    this.riding = !this.riding;
    // Hands go on the pedals: whatever tool was out is put away while riding.
    if (this.riding) {
      if (this.tool === 'rod') this.cancelFishing();
      this.tool = 'hand';
    }
    this.notice(this.riding ? '수레를 탔어요.' : '수레에서 내렸어요.');
    this.publish(true);
  }

  /** The snake hut is a solo game: shared villages see the door but it stays shut. */
  enterHut(): void {
    if (this.hut || this.climb || this.indoors || this.arriving) return;
    if (this.owner || !this.soloId) return void this.notice('뱀 오두막은 혼자 마을에서만 열려요.');
    if (this.tool === 'rod') this.cancelFishing();
    this.tool = 'hand';
    this.route = [];
    this.target = null;
    this.vx = this.vy = 0;
    if (this.riding) {
      this.riding = false;
      this.publish(true);
    }
    const seed = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
    this.hut = createHutRun(seed, window.innerHeight > window.innerWidth * 1.1);
    this.notice('도토리 3개를 모아 입구로 돌아오세요. 뱀을 조심해요!');
  }

  /** Back out of the door: with the acorns (reward), caught, or by choice. */
  leaveHut(): void {
    const run = this.hut;
    if (!run) return;
    this.hut = null;
    this.p = this.layout.walking.arrival({ x: HUT_DOOR.x, y: HUT_DOOR.y + 6 }, (x, y) => this.isClear(x, y));
    this.vx = this.vy = 0;
    if (run.status === 'escaped') {
      this.state.coins += HUT_REWARD;
      const gain = award(this.state, 'hut', this.worldNow());
      this.save();
      this.sound.beep(784, 0.12);
      const level = gain.levelUp ? ` 레벨 ${gain.levelUp}이 됐어요!` : '';
      this.notice(`도토리를 모두 들고 빠져나왔어요! ${HUT_REWARD}코인과 경험치 ${gain.xp}을 받았어요.${level}`);
    } else if (run.status === 'caught') this.notice('뱀에게 잡혔어요. 오두막 밖으로 나왔어요.');
    else this.notice('오두막에서 나왔어요.');
  }

  /** The squirrel offers the climb in solo and shared villages alike. */
  talkToSquirrel(): void {
    if (this.hut || this.climb || this.indoors || this.arriving) return;
    // Talking again while it asks is the same as saying yes.
    if (this.squirrelTalk === 'ask' || this.squirrelTalk === 'rules') return void this.enterClimb();
    this.squirrelTalk = this.owner || this.soloId ? 'ask' : 'solo';
  }

  /** Dami stops talking when the Decko walks off or anything else takes over the screen. */
  quietSquirrel(): void {
    if (!this.squirrelTalk) return;
    const far = Math.hypot(this.p.x - CLIMB_NPC.x, this.p.y - CLIMB_NPC.y) > 110;
    if (far || this.modal || this.indoors || this.arriving || this.hut || this.climb || this.friendChat)
      this.squirrelTalk = null;
  }

  enterClimb(): void {
    if (this.hut || this.climb || this.indoors || this.arriving || (!this.owner && !this.soloId)) return;
    // Shared villages: the server records the start, so it can check the climb before paying.
    if (this.owner && !this.locationAction('climb-start')) return;
    if (this.tool === 'rod') this.cancelFishing();
    this.tool = 'hand';
    this.farmSelection = null;
    this.route = [];
    this.target = null;
    this.vx = this.vy = 0;
    if (this.riding) this.riding = false;
    this.squirrelTalk = null;
    this.climb = createClimbRun();
    this.notice('꼭대기의 황금 도토리까지 올라가요! 쉼터 가지는 중간에 하나뿐이에요.');
  }

  /** Back down at the squirrel: from the top (reward) or by choice. */
  leaveClimb(): void {
    const run = this.climb;
    if (!run) return;
    this.p = this.layout.walking.arrival({ x: CLIMB_NPC.x, y: CLIMB_NPC.y + 14 }, (x, y) => this.isClear(x, y));
    this.vx = this.vy = 0;
    // Shared villages: the server pays (or says why not) and its result shows the notice. The finish
    // goes out while the last spot on the tree is still being sent, then the move clears the climb.
    if (this.owner && run.status === 'done') this.locationAction('climb-finish');
    this.climb = null;
    if (this.owner) {
      if (run.status !== 'done') this.notice('나무에서 내려왔어요. 다람이가 기다리고 있어요.');
      this.publish(true);
    } else if (run.status === 'done') {
      this.state.coins += CLIMB_REWARD;
      const gain = award(this.state, 'climb', this.worldNow());
      this.save();
      this.sound.beep(880, 0.12);
      const level = gain.levelUp ? ` 레벨 ${gain.levelUp}이 됐어요!` : '';
      this.notice(`황금 도토리에 닿았어요! ${CLIMB_REWARD}코인과 경험치 ${gain.xp}을 받았어요.${level}`);
    } else this.notice('나무에서 내려왔어요. 다람이가 기다리고 있어요.');
  }

  /** Wakes before the input is handled, so the same input can move or act. */
  recordActivity(): void {
    this.resetIdle();
    // The start packet may already be in flight. WebSocket order puts the exit after it.
    if (!this.autoWorking && this.actionPending.has('auto-work-start::')) this.locationAction('auto-work-stop');
  }

  resetIdle(): void {
    if (this.idle === 'going-home') {
      this.route = [];
      this.target = null;
      this.vx = this.vy = 0;
    }
    this.idle = 'awake';
    this.idleSince = performance.now();
  }

  updateIdle(now: number, heldInput: boolean): void {
    // Going inside, dozing off or changing worlds puts the cart away.
    if (this.riding && !this.canRide) {
      this.riding = false;
      this.publish(true);
    }
    // Nobody dozes off with a snake around.
    if (this.hut || this.climb) return void this.resetIdle();
    if (
      heldInput ||
      this.arriving ||
      this.modal ||
      this.friendChat ||
      this.indoors ||
      (this.netStatus !== 'solo' && (this.netStatus !== 'online' || !this.worldReady)) ||
      (this.idle !== 'going-home' && this.route.length)
    ) {
      this.resetIdle();
      return;
    }
    const elapsed = now - this.idleSince;
    if (this.idle === 'awake' && elapsed >= IDLE_SLEEP_MS) {
      this.cancelFishing();
      this.idle = 'sleeping';
      this.idleSince = now;
    } else if (this.idle === 'sleeping' && elapsed >= IDLE_WALK_HOME_MS) {
      const door = this.layout.walking.arrival(this.places.home!);
      if (this.go(door, () => this.startAutoWork(door))) this.idle = 'going-home';
      else this.resetIdle();
    }
  }

  private startAutoWork(door: Point): void {
    this.resetIdle();
    if (this.distanceTo(door) > 24) return;
    if (this.netStatus === 'online') this.locationAction('auto-work-start');
    else if (this.netStatus === 'solo') this.enterSoloHome();
  }

  get season(): Season {
    return islandSeason(this.worldNow(), this.owner ? 'auto' : this.state.season);
  }

  /** Server time, corrected by the latest observed clock skew. */
  worldNow(): number {
    return Date.now() + (this.owner ? this.clockSkew : 0);
  }

  notice(text: string): void {
    const note = el('note');
    note.removeAttribute('data-catch');
    note.textContent = text;
    this.toastUntil = Date.now() + 3800;
  }

  noteEvent(msg: string): void {
    if (!msg) return;
    this.spaceEvents.push({ msg, expires: Date.now() + 3200 });
    this.spaceEvents = this.spaceEvents.slice(-2);
    el('spaceEvent').textContent = msg;
    el('spaceEvent').hidden = false;
  }

  burst(x: number, y: number, kind: Fx['kind']): void {
    for (let i = 0; i < 7; i++) {
      const a = (i + 0.5) * ((Math.PI * 2) / 7);
      this.fx.push({
        x,
        y,
        dx: Math.cos(a) * (13 + i * 2),
        dy: Math.sin(a) * 19 - 15,
        life: 0,
        duration: 0.43 + i * 0.035,
        kind,
      });
    }
  }

  /** Applies the server's view of my profile. */
  palette(self: SelfState): void {
    this.onlineSelf = self;
    if (self.name) {
      this.state.name = this.profileName = self.name;
      const saved = this.library.shared(this.activeRoom);
      if (saved && saved.name !== self.name) this.library.remember({ ...saved, name: self.name });
    }
    for (const k of [
      'coins',
      'xp',
      'affection',
      'hunger',
      'bought',
      'potted',
      'kind',
      'color',
      'accessory',
      'roof',
      'decor',
      'harvest',
      'fruit',
      'fish',
      'catches',
      'fishing',
      'pocket',
    ] as const) {
      if (self[k] !== undefined) (this.state as unknown as Record<string, unknown>)[k] = self[k];
    }
    this.state.start = self.focusStarted ?? (self.busyUntil ? self.busyUntil - FOCUS_MS : 0);
    this.autoWorking = self.autoWorking === true;
    if (this.indoors) {
      this.resetIdle();
      this.friendChat = false;
      this.route = [];
      this.target = null;
    }
  }

  /** Applies a world broadcast, ignoring stale revisions. */
  world(w: WorldState | undefined): void {
    if (!w) return;
    if (Number.isFinite(w.serverNow)) this.clockSkew = w.serverNow! - Date.now();
    if (this.worldState && w.rev < this.worldState.rev) return;
    const slots = w.homes.map((home) => home.slot);
    const built = slots.filter((slot) => !this.homeSlots.includes(slot));
    this.homeSlots = slots;
    this.worldState = w;
    this.state.ground = w.ground ?? expandLegacyBeds(w.plots);
    this.worldReady = true;
    if (!this.arriving && built.length) {
      if (houseBlocked(this.p.x, this.p.y, built))
        this.p = this.layout.walking.arrival(this.p, (x, y) => this.isClear(x, y));
      if (this.target) this.go(this.target.goal, this.target.action);
    }
  }

  /** Sends an action to the server, at most once per key until the result arrives. */
  locationAction(action: ActionKey, fields: Record<string, unknown> = {}): boolean {
    if (!this.owner || this.socket?.readyState !== 1 || !this.worldReady) {
      const message = '마을에 연결된 뒤 다시 시도해 주세요.';
      if (action === 'buy') this.purchaseFeedback(message);
      else this.notice(message);
      return false;
    }
    const key = `${action}:${fields.op ?? ''}:${fields.index ?? ''}`;
    if (this.actionPending.has(key)) return false;
    const id = crypto.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}-${++this.actionNo}`;
    this.actionPending.set(key, id);
    this.publish(true);
    this.send({ type: 'action', id, action, ...fields });
    setTimeout(() => {
      if (this.actionPending.get(key) !== id) return;
      this.actionPending.delete(key);
      this.send({ type: 'sync' });
      const message = '연결이 느려요. 마을 상태를 확인하고 있어요.';
      if (action === 'buy') this.purchaseFeedback(message);
      else this.notice(message);
    }, 5500);
    return true;
  }

  /** Hold at full until the next settlement arrives; the HUD never pays or predicts a new balance. */
  homeIncomeProgress(now: number): number | null {
    const since = this.owner ? this.onlineSelf?.homePaidAt : this.homePaidAt;
    if (!this.autoWorking || !since) return null;
    return Math.min(100, Math.max(0, Math.floor(((now - since) * 100) / INCOME_MINUTE_MS)));
  }

  /** Syncs home income and other private state; online the server owns the clock. */
  sync(now = Date.now()): void {
    if (this.owner) {
      if (now - this.netTimer > 4700) {
        this.netTimer = now;
        this.send({ type: 'sync' });
      }
      return;
    }
    if (!this.autoWorking || !this.homePaidAt) return;
    const next = settleIncome(this.state, this.homePaidAt, now);
    if (next !== this.homePaidAt) {
      this.homePaidAt = next;
      this.save();
    }
  }

  private enterSoloHome(): void {
    this.cancelFishing();
    this.p = this.layout.walking.arrival(this.places.home!);
    this.autoWorking = true;
    this.homePaidAt = this.worldNow();
    this.route = [];
    this.target = null;
    this.friendChat = false;
  }

  /** Set by the scene: world point to screen point, so the action bubble can sit next to its object. */
  screenOf?: (point: Point) => Point;

  /** Set by the HUD: the Decko was dragged out of the house window. */
  walkOut?: () => void;

  /** Solo play applies growth here; online the server does and the next state carries it back. */
  private grow(event: 'fish' | 'fruit' | 'harvest'): void {
    if (this.netStatus === 'solo') award(this.state, event, this.worldNow());
  }

  /** Eat one fruit, fish or crop from the bag: the Decko's hunger fills. Returns what to tell the player. */
  eat(food: Food): string {
    if (this.state[food] <= 0) return '먹을 게 없어요.';
    if (this.netStatus !== 'solo') {
      this.locationAction('eat', { food });
      return '';
    }
    if (viewGrowth(this.state, this.worldNow()).hunger >= MAX_STAT) return '배가 불러서 더 먹을 수 없어요.';
    eat(this.state, food, this.worldNow());
    this.state[food]--;
    this.save();
    return `맛있게 먹었어요. 포만감 ${Math.round(this.state.hunger)} / ${MAX_STAT}`;
  }

  /** A tilled bed close enough to sow, or null: seeds can only be used there. */
  sowSpot(): LandAction | null {
    if (this.indoors) return null;
    const { landAction } = this.layout.garden;
    const now = this.worldNow();
    let best: LandAction | null = null;
    let nearest = REACH + 1;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const index = cellAt({ x: this.p.x + dx * CELL_W, y: this.p.y + dy * CELL_H });
        if (index < 0) continue;
        const action = landAction(this.state.ground, 'hand', index, now);
        const d = this.distanceTo(cellCenter(index));
        if (action?.op === 'sow' && d < nearest) {
          best = action;
          nearest = d;
        }
      }
    return best;
  }

  /** Sow one seed on the nearest bed; false when there is none within reach. */
  useSeeds(): boolean {
    const spot = this.sowSpot();
    if (!spot) return false;
    this.tend(spot);
    return true;
  }

  /** The Decko leaves for a walk on the desktop; the time away is what it earns from. */
  beginWalk(): void {
    if (this.owner) this.locationAction('walk-start');
    else {
      beginWalk(this.state, this.worldNow());
      this.save();
    }
  }

  /** Back from the walk: affection and experience for the minutes actually spent. */
  endWalk(): void {
    if (this.owner) {
      this.locationAction('walk-end');
      return;
    }
    const done = endWalk(this.state, this.worldNow());
    this.save();
    if (done) this.notice(`${done.minutes}분 산책했어요. 경험치 +${done.xp}`);
  }

  /** Nearest labeled spot within reach, or null. */
  near(): string | null {
    let key: string | null = null;
    let best = 65;
    for (const [k, q] of Object.entries(this.places)) {
      if (k === 'pot' && (!this.state.bought || this.state.potted)) continue;
      const d = Math.hypot(this.p.x - q.x, this.p.y - q.y);
      if (d < best) {
        best = d;
        key = k;
      }
    }
    return key;
  }

  /** Contextual hand action: standing at the door still prioritizes entering the house. */
  nearMailbox(): number | null {
    if (__IOS_SOLO__) return null;
    if (this.tool !== 'hand' || this.indoors || this.arriving) return null;
    let nearest = MAIL_REACH;
    let selected: number | null = null;
    for (const slot of this.homeSlots) {
      const home = villageMap.homes[slot];
      if (!home) continue;
      const box = houseMailbox(home.door);
      const d = this.distanceTo(box);
      if (this.distanceTo(home.door) < 27 && d > 26) continue;
      if (d < nearest) {
        nearest = d;
        selected = slot;
      }
    }
    return selected;
  }

  mailboxAt(point: Point): number | null {
    if (__IOS_SOLO__) return null;
    if (this.tool !== 'hand') return null;
    for (const slot of this.homeSlots) {
      const home = villageMap.homes[slot];
      if (!home) continue;
      const box = houseMailbox(home.door);
      if (Math.abs(box.x - point.x) <= 18 && point.y >= box.y - 49 && point.y <= box.y + 10) return slot;
    }
    return null;
  }

  tapMailbox(point: Point): boolean {
    const slot = this.mailboxAt(point);
    if (slot === null) return false;
    const box = houseMailbox(villageMap.homes[slot]!.door);
    if (this.distanceTo(box) <= MAIL_REACH - 4) {
      this.route = [];
      this.target = null;
      this.mailAction?.(slot);
    } else {
      const front = { x: box.x, y: box.y + 31 };
      this.go(this.isClear(front.x, front.y) ? front : box, () => this.mailAction?.(slot));
    }
    return true;
  }

  /** Selecting the shop walks to its real door before opening the counter. */
  visitShop(): void {
    if (this.indoors || this.modal || this.arriving || this.friendChat) return;
    const door = this.places.shop!;
    const open = () => {
      if (this.distanceTo(door) < 65) this.shopAction?.();
    };
    if (this.distanceTo(door) <= 32) open();
    else this.go(door, open);
  }

  private distanceTo(q: Point): number {
    return Math.hypot(this.p.x - q.x, this.p.y - q.y);
  }

  stopRoute(): void {
    this.route = [];
    this.target = null;
    this.vx = this.vy = 0;
  }

  /** Walks to a spot, then runs an action. */
  go(goal: Place, action: (() => void) | null = null): boolean {
    this.cancelFishing();
    if (this.indoors) {
      this.notice('먼저 집에서 나와 주세요.');
      return false;
    }
    const movement = this.elevationMovement();
    // The nearest grid node to a tap below a cliff may be on top of it.
    // Move a tap in the margin onto grass on the same side of the cliff.
    let destination = goal;
    if (movement && this.isClear(goal.x, goal.y) && !movement.walkable(goal.x, goal.y)) {
      destination = this.layout.walking.arrival(
        goal,
        (x, y) => movement.walkable(x, y) && movement.segment(goal, { x, y }),
      );
    }
    this.route = plan(this.p, destination, movement?.walkable ?? ((x, y) => this.isClear(x, y)), movement?.walkSegment);
    this.target = this.route.length ? { goal, action, started: this.t } : null;
    if (!this.route.length) this.notice('그쪽으로는 걸어갈 수 없어요.');
    return !!this.route.length;
  }

  get bagGrid(): boolean {
    return this.gearMode || this.state.pocket.farm !== undefined || this.state.pocket.outdoor !== undefined;
  }

  get gearMode(): boolean {
    return hasIslandFinish(this.layout.recipe);
  }

  canEquip(tool: Tool): boolean {
    return (!this.gearMode && tool !== 'axe' && tool !== 'pickaxe') || ownsTool(this.state.pocket, tool);
  }

  equip(tool: Tool): void {
    if (this.indoors || this.modal || this.tool === tool) return;
    if (!this.canEquip(tool)) return void this.notice('상점에서 도구를 먼저 사 주세요.');
    if (this.tool === 'rod') this.cancelFishing();
    // Picking up a tool means stepping out of the cart first.
    if (this.riding && tool !== 'hand') {
      this.riding = false;
      this.notice('수레에서 내렸어요.');
      this.publish(true);
    }
    this.tool = tool;
    this.route = [];
    this.target = null;
  }

  chooseFarm(op: FarmOp, crop?: CropId): void {
    if (this.indoors || this.arriving) return;
    this.cancelOutdoor();
    if (this.riding) this.toggleCart();
    this.equip('hand');
    this.route = [];
    this.target = null;
    this.farmSelection = { op, crop };
  }

  farmActionAt(index = this.aimCell(), allowDiscard = true): { op: FarmOp; crop?: CropId } | null {
    if (this.outdoorMode) return null;
    if (this.farmSelection) return this.farmSelection;
    if (this.tool !== 'hand' || !this.state.ground.farm) return null;
    if (this.state.ground.farm.sprinklers[index]?.owner === this.slot) return { op: 'lift-sprinkler' };
    const progress = farmStatus(this.state.ground.farm, index, this.worldNow(), farmWeather);
    if (progress?.ready) return { op: 'reap' };
    return allowDiscard && progress?.dormant && this.state.ground.farm.crops[index]?.owner === this.slot
      ? { op: 'discard' }
      : null;
  }

  farmCanAct(index = this.aimCell(), ignoreReach = false): boolean {
    const choice = this.farmActionAt(index);
    if (!choice || index < 0) return false;
    return farmAction(
      this.layout.garden,
      { ...this.state.ground },
      { ...this.state.pocket },
      ignoreReach ? cellCenter(index) : this.p,
      this.netStatus === 'solo' ? 0 : this.slot,
      this.worldNow(),
      farmWeather,
      choice.op,
      index,
      choice.crop,
    ).ok;
  }

  farmLabel(index = this.aimCell()): string {
    const mode = this.farmSelection;
    const farm = this.state.ground.farm;
    const crop = farm?.crops[index];
    const progress = farm && crop ? farmStatus(farm, index, this.worldNow(), farmWeather) : undefined;
    if (progress && crop && (mode || this.tool === 'hand')) {
      const name = CROPS[crop.id].name;
      if (mode?.op === 'discard') return `${name} · 작물 걷어내기`;
      if (progress.ready) return `${name} · 수확 가능`;
      if (progress.dormant) return `${name} · ${SEASON_NAMES[CROPS[crop.id].season]}에 다시 자라요`;
      return (
        name +
        ' · ' +
        progress.growth +
        '/' +
        progress.days +
        '일 · ' +
        (progress.watered ? '촉촉해요' : '물이 필요해요')
      );
    }
    if (!mode) return '';
    if (mode.op === 'sow' && mode.crop) return `${CROPS[mode.crop].name} 씨앗 심기`;
    if (mode.op === 'water') return '물 주기';
    if (mode.op === 'place-sprinkler') return '스프링클러 놓기';
    if (mode.op === 'lift-sprinkler') return '스프링클러 거두기';
    if (mode.op === 'discard') return '작물 걷어내기';
    return '수확하기';
  }

  tendFarm(index: number, choice: { op: FarmOp; crop?: CropId }): void {
    if (this.indoors || this.modal || this.arriving || this.friendChat) return;
    if (this.netStatus !== 'solo') {
      this.locationAction('farm', { op: choice.op, index, kind: choice.crop });
      return;
    }
    const result = farmAction(
      this.layout.garden,
      this.state.ground,
      this.state.pocket,
      this.p,
      0,
      this.worldNow(),
      farmWeather,
      choice.op,
      index,
      choice.crop,
    );
    if (result.ok) {
      this.state.ground = { ...this.state.ground };
      if (choice.op === 'reap') this.state.harvest++;
      this.tendedFarm(choice.op, index);
      this.save();
    }
    this.notice(result.message);
  }

  tendedFarm(op: string, index: number): void {
    const p = cellCenter(index);
    this.harvestBeat = { at: this.t, point: p, op };
    if (op === 'water') {
      this.toolGesture = { tool: 'watering', at: this.t, point: p };
      this.burst(p.x, p.y, 'water');
    } else if (op === 'reap') this.burst(p.x, p.y, 'bloom');
    if (op === 'lift-sprinkler' || op === 'place-sprinkler' || op === 'discard') this.farmSelection = null;
    this.sound.beep(op === 'water' ? 325 : 470, 0.08);
  }

  chooseOutdoor(id: OutdoorId | null): void {
    if (this.indoors || this.arriving || (id && !this.state.pocket.outdoor?.[id])) return;
    this.farmSelection = null;
    if (this.riding) this.toggleCart();
    this.equip('hand');
    this.route = [];
    this.target = null;
    this.outdoorMode = { id, rotation: 0, index: null };
  }

  cancelOutdoor(): void {
    this.outdoorMode = null;
  }

  rotateOutdoor(): void {
    if (!this.outdoorMode?.id) return;
    this.outdoorMode.rotation = ((this.outdoorMode.rotation + 1) % 4) as OutdoorRotation;
  }

  outdoorTarget(index = this.outdoorMode?.index ?? this.aimCell()) {
    const mode = this.outdoorMode;
    if (!mode) return;
    const placed = mode.id ? undefined : outdoorAt(this.state.ground, index);
    const item = mode.id ? { id: mode.id, anchor: index, rotation: mode.rotation, ownerId: String(this.slot) } : placed;
    return {
      index,
      item,
      name: item ? outdoorSpec(item.id)!.name : '거두기',
      cells: item ? (outdoorPlacementCells(item) ?? []) : index >= 0 ? [index] : [],
      op: mode.id ? 'place-outdoor' : 'lift-outdoor',
    };
  }

  private outdoorRules(target: NonNullable<ReturnType<Game['outdoorTarget']>>, preview: boolean) {
    const ground = preview ? { ...this.state.ground } : this.state.ground;
    const pocket = preview ? { ...this.state.pocket } : this.state.pocket;
    const occupants = [...this.peers.values()].flatMap((p) =>
      p.busy || p.x === undefined || p.y === undefined ? [] : [{ x: p.x, y: p.y }],
    );
    return this.layout.garden.tendOutdoor(
      ground,
      pocket,
      this.p,
      this.netStatus === 'solo' ? '0' : String(this.slot),
      target.op,
      target.index,
      target.item?.id,
      target.item?.rotation,
      occupants,
    );
  }

  outdoorAwaiting(target = this.outdoorTarget()): boolean {
    return !!target && this.actionPending.has(`tend:${target.op}:${target.index}`);
  }

  outdoorFeedback(target = this.outdoorTarget()): string {
    if (!target) return '';
    if (!target.item) return '거둘 물건이 놓인 칸을 골라 주세요.';
    if (this.netStatus !== 'solo' && this.netStatus !== 'online') return '마을에 연결된 뒤 다시 시도해 주세요.';
    if (this.outdoorAwaiting(target)) return '마을에 확인하고 있어요.';
    const check = this.outdoorRules(target, true);
    return check.ok ? '' : check.message;
  }

  commitOutdoor(): void {
    if (!this.outdoorMode || this.indoors || this.modal || this.arriving) return;
    const target = this.outdoorTarget();
    if (!target) return;
    const error = this.outdoorFeedback(target);
    if (error) return void this.notice(error);
    this.route = [];
    this.target = null;
    if (this.netStatus !== 'solo') {
      this.locationAction('tend', {
        op: target.op,
        index: target.index,
        kind: target.item?.id,
        rotation: target.item?.rotation,
      });
      return;
    }
    const result = this.outdoorRules(target, false);
    if (result.ok) {
      this.state.ground = { ...this.state.ground };
      this.sound.beep(target.op === 'place-outdoor' ? 450 : 510, 0.07);
      this.save();
      this.cancelOutdoor();
    }
    this.notice(result.message);
  }

  outdoorSeat(index = this.aimCell()): boolean {
    if (this.tool !== 'hand' || this.modal || this.indoors || this.outdoorMode || this.farmSelection) return false;
    const item = outdoorAt(this.state.ground, index);
    return !!item && outdoorSpec(item.id)?.use === 'seat' && this.distanceTo(cellCenter(index)) <= REACH;
  }

  outdoorRest(index: number): boolean {
    if (!this.outdoorSeat(index)) return false;
    this.route = [];
    this.target = null;
    this.restAt = this.t;
    this.notice('여기서 잠깐 쉬어 가요.');
    return true;
  }

  aimCell(): number {
    return cellAt({ x: this.p.x + this.heading.x * 39, y: this.p.y + this.heading.y * 39 });
  }

  landHint(): LandAction | null {
    const now = this.worldNow();
    const ground = this.state.ground;
    if (this.tool === 'rod') return null;
    const { gridObjects, landAction, rockCells } = this.layout.garden;
    if (this.tool === 'axe' || this.tool === 'pickaxe') {
      const aimed = landAction(ground, this.tool, this.aimCell(), now);
      if (aimed && this.distanceTo(cellCenter(aimed.index)) <= REACH) return aimed;
      let best: LandAction | null = null;
      let nearest = 51;
      const sites = this.tool === 'axe' ? [...gridObjects(ground)].map(([i]) => i) : rockCells;
      for (const index of sites) {
        const d = this.distanceTo(cellCenter(index));
        const action = d < nearest && landAction(ground, this.tool, index, now);
        if (action) {
          best = action;
          nearest = d;
        }
      }
      return best;
    }
    if (this.tool !== 'hand') return landAction(ground, this.tool, this.aimCell(), now);
    if (this.gearMode && this.near() === 'pot' && this.distanceTo(this.places.pot!) < 26) return null;
    const ahead = this.aimCell();
    let best: LandAction | null = null;
    let distance = 51;
    for (const [i] of gridObjects(ground)) {
      const d = this.distanceTo(cellCenter(i));
      if (d >= distance) continue;
      const action = landAction(ground, 'hand', i, now);
      if (action) {
        best = action;
        distance = d;
      }
    }
    if (best) return best;
    // Hands can also pick what's immediately underfoot, not just the tile in front.
    return landAction(ground, 'hand', ahead, now) ?? landAction(ground, 'hand', cellAt(this.p), now);
  }

  /** Returns true if the user's tap selected a tool action instead of ordinary walking. */
  tapLand(point: Point): boolean {
    const farmCell = cellAt(point);
    const farmChoice = this.farmActionAt(farmCell, false);
    if (farmChoice) {
      if (this.farmSelection && !this.layout.garden.editableCell(farmCell)) return false;
      const spot = farmCell >= 0 ? cellCenter(farmCell) : point;
      if (this.distanceTo(spot) <= REACH) this.tendFarm(farmCell, farmChoice);
      else {
        if (!this.farmCanAct(farmCell, true)) return false;
        const distance = this.distanceTo(spot);
        const stand = {
          x: spot.x + ((this.p.x - spot.x) * 38) / distance,
          y: spot.y + ((this.p.y - spot.y) * 38) / distance,
        };
        if (this.isClear(stand.x, stand.y)) this.go(stand, () => this.tendFarm(farmCell, farmChoice));
        else this.notice('밭 가까이 가 주세요.');
      }
      return true;
    }
    if (this.outdoorMode) {
      const index = cellAt(point);
      this.outdoorMode.index = index;
      this.stopRoute();
      if (index < 0) return true;
      const spot = cellCenter(index);
      const target = this.outdoorTarget(index)!;
      const blocks = target.op === 'place-outdoor' && target.item && outdoorSpec(target.item.id)?.blocking;
      const onFootprint = (p: Point) =>
        blocks &&
        target.cells.some((id) => {
          const tile = cellCenter(id);
          return Math.abs(p.x - tile.x) <= CELL_W / 2 + 8 && Math.abs(p.y - tile.y) <= CELL_H / 2 + 8;
        });
      if (this.distanceTo(spot) > REACH || onFootprint(this.p)) {
        const bearing = Math.atan2(this.p.y - spot.y, this.p.x - spot.x);
        for (const offset of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
          const angle = bearing + offset;
          const stand = { x: spot.x + 52 * Math.cos(angle), y: spot.y + 52 * Math.sin(angle) };
          if (!onFootprint(stand) && this.isClear(stand.x, stand.y) && this.go(stand)) break;
        }
      }
      return true;
    }
    if (this.outdoorRest(cellAt(point))) return true;
    if (this.tool === 'rod') {
      if (this.state.fishing) {
        this.reel();
        return true;
      }
      if (!this.layout.walking.isWater(point.x, point.y)) return false;
      this.castAt(point);
      return true;
    }
    const ground = this.state.ground;
    const now = this.worldNow();
    const { actionSpot, groundKind, hitObject, landAction, objectAt } = this.layout.garden;
    const picked = this.tool === 'path' ? -1 : hitObject(ground, point, now);
    const index = picked >= 0 ? picked : cellAt(point);
    const action = landAction(ground, this.tool, index, now);
    if (!action) {
      const obj = objectAt(ground, index);
      if (obj && treeObject(obj) && this.tool === 'hand') {
        this.notice('열매가 자라고 있어요.');
        return true;
      }
      if (this.tool === 'hand' || this.tool === 'axe' || this.tool === 'pickaxe') return false;
      this.notice(
        groundKind(ground, index, now) === 'seed' ? '새싹이 자라고 있어요.' : '이 자리는 이 도구로 가꿀 수 없어요.',
      );
      return true;
    }
    const spot = actionSpot(action.index)!;
    const d = this.distanceTo(spot);
    const needsSpace = needsPlacementSpace(action.op) && d < 29;
    if (d <= REACH - 5 && !needsSpace) {
      this.route = [];
      this.target = null;
      this.tend(action);
    } else {
      const stand =
        d < 1
          ? { x: spot.x, y: spot.y + 35 }
          : {
              x: spot.x + ((this.p.x - spot.x) * 35) / d,
              y: spot.y + ((this.p.y - spot.y) * 35) / d,
            };
      this.go({ ...(this.isClear(stand.x, stand.y) ? stand : spot), label: action.label }, () => this.tend(action));
    }
    return true;
  }

  private tend({ op, index }: LandAction): void {
    if (this.indoors || this.modal) return;
    const { actionSpot, tendGround } = this.layout.garden;
    const spot = actionSpot(index);
    if (!spot || this.distanceTo(spot) > REACH) return void this.notice('조금만 더 가까이 가 보세요.');
    if (op === 'check-mail') {
      if (this.layout.garden.objectAt(this.state.ground, index)?.kind === 'mailbox') {
        this.sound.beep(390, 0.08);
        this.mailAction?.(null, index);
      }
      return;
    }
    if (op === 'rest') {
      this.restAt = this.t;
      this.notice('여기서 잠깐 쉬어 가요.');
      return;
    }
    const resource = gatherKind(op);
    if (!canSpend(this.state.pocket, op))
      return void this.notice(resource ? '가방이 꽉 찼어요.' : '가방에 필요한 물건이 없어요.');
    if ((this.gearMode || resource) && !ownsToolForAction(this.state.pocket, op))
      return void this.notice(
        resource === 'stone'
          ? '곡괭이가 필요해요.'
          : resource === 'wood'
            ? '도끼가 필요해요.'
            : '가방에 필요한 물건이 없어요.',
      );
    if (this.netStatus !== 'solo') return void this.locationAction('tend', { op, index });
    const text = tendGround(this.state.ground, this.p, op, index, this.worldNow());
    if (!text)
      return void this.notice(
        resource && this.layout.garden.resourceReadyAt(this.state.ground, index, resource) > this.worldNow()
          ? resource === 'stone'
            ? '잠시 뒤에 이 바위에서 다시 캘 수 있어요.'
            : '목재가 다시 자라기까지 조금 기다려요.'
          : op === 'fruit'
            ? '과일이 다시 자라고 있어요.'
            : '이 자리는 이미 달라졌어요.',
      );
    this.state.ground = { ...this.state.ground };
    settlePocket(this.state.pocket, op);
    if (op === 'fruit') {
      this.state.fruit++;
      this.grow('fruit');
    }
    if (op === 'reap') {
      this.state.harvest++;
      this.grow('harvest');
    }
    this.tended(op, index);
    this.notice(text);
    this.save();
  }

  toolGesture?: ToolGesture;

  tended(op: string, index: number): void {
    const tree = op === 'fruit' ? this.layout.garden.objectAt(this.state.ground, index) : null;
    const p = cellCenter(index);
    this.harvestBeat = {
      at: this.t,
      point: p,
      op,
      fruit: tree?.kind === 'apple' || tree?.kind === 'orange' ? tree.kind : undefined,
    };
    if (op === 'place-outdoor' || op === 'lift-outdoor') {
      const target = this.outdoorTarget();
      if (target?.op === op && target.index === index) this.cancelOutdoor();
      this.sound.beep(op === 'place-outdoor' ? 450 : 510, 0.07);
      return;
    }
    const resource = gatherKind(op);
    if (resource) {
      this.toolGesture = { tool: resource === 'stone' ? 'pickaxe' : 'axe', at: this.t, point: p };
      this.burst(p.x, p.y - (resource === 'stone' ? 9 : 19), resource);
      this.sound.beep(resource === 'stone' ? 278 : 182, 0.075);
      return;
    }
    if (op === 'till') this.toolGesture = { tool: 'hoe', at: this.t, point: p };
    if (op === 'reap') this.burst(p.x, p.y - 4, 'bloom');
    this.restAt = this.t;
    if (op === 'fruit' || op === 'reap') this.sound.chime([523, 784]);
    else this.sound.beep(330, 0.06);
  }

  fishingReel?: { line: Fishing; caught: boolean; at: number };
  latestCatch?: FishId;

  announceCatch(id: FishId): void {
    this.latestCatch = id;
    this.notice(`${FISH[id].name} 한 마리를 잡았어요!`);
    el('note').setAttribute('data-catch', '');
    this.toastUntil = Date.now() + 5700;
  }
  private fishingSound?: string;

  watchFishing(): void {
    const line = this.state.fishing;
    if (!line) {
      this.fishingSound = undefined;
      return;
    }
    const phase = fishingPhase(line, this.worldNow());
    const key = `${line.biteAt}:${phase}`;
    if (key === this.fishingSound) return;
    this.fishingSound = key;
    if (phase === 'bite') this.sound.beep(410, 0.11);
    else if (phase === 'nibble') this.sound.beep(245, 0.055);
  }

  showReel(line: Fishing, caught: boolean): void {
    this.fishingReel = { line, caught, at: this.t };
    if (caught && line.species) this.announceCatch(line.species);
    this.sound.beep(caught ? 650 : 255, 0.12);
  }

  fishTarget(): Point | null {
    for (const d of [21, 36, 51, 70, 88]) {
      const p = { x: this.p.x + this.heading.x * d, y: this.p.y + this.heading.y * d };
      if (canCast(this.p, p, this.layout.walking)) return p;
    }
    return null;
  }

  castAt(spot: Point): void {
    if (this.indoors || this.modal || this.state.fishing || !this.canEquip('rod')) return;
    this.fishingReel = undefined;
    const { walking } = this.layout;
    if (!canCast(this.p, spot, walking)) {
      let closest: Point | null = null;
      let best = Infinity;
      for (const r of [22, 45, CAST_RANGE - 7])
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8;
          const stand = { x: spot.x + Math.cos(a) * r, y: spot.y + Math.sin(a) * r };
          const d = this.distanceTo(stand);
          if (d < best && this.isClear(stand.x, stand.y) && canCast(stand, spot, walking)) {
            closest = stand;
            best = d;
          }
        }
      if (closest)
        this.go(closest, () => {
          if (canCast(this.p, spot, walking)) this.castAt(spot);
        });
      else this.notice('해안 가까운 물에 던져 보세요.');
      return;
    }
    this.route = [];
    this.target = null;
    this.vx = this.vy = 0;
    if (this.netStatus !== 'solo') return void this.locationAction('cast', { ...spot });
    this.state.fishing = castLine(this.p, spot, this.worldNow(), walking);
  }

  reel(): void {
    const line = this.state.fishing;
    if (!line) return;
    if (this.netStatus !== 'solo') return void this.locationAction('reel');
    this.state.fishing = null;
    const caught = reelLine(this.p, line, this.worldNow(), this.layout.walking);
    this.showReel(line, caught);
    if (caught) {
      const message = collectFish(this.state, line);
      if (!line.species) this.notice(message);
      this.grow('fish');
      this.save();
    } else this.notice('물고기를 놓쳤어요.');
  }

  cancelFishing(): void {
    if (!this.state.fishing) return;
    if (this.netStatus === 'online') this.locationAction('cancel-fishing');
    this.state.fishing = null;
  }

  /** Explicit destinations do not use the equipped tool. */
  act(key?: string | null): void {
    this.sync();
    if (this.autoWorking) {
      if (this.owner) this.locationAction('auto-work-stop');
      else {
        this.autoWorking = false;
        this.homePaidAt = 0;
      }
      this.resetIdle();
      return;
    }
    if (key === undefined && !this.state.start) {
      if (this.outdoorMode) return void this.commitOutdoor();
      const farmChoice = this.farmActionAt();
      if (farmChoice) return void this.tendFarm(this.aimCell(), farmChoice);
      if (this.outdoorRest(this.aimCell())) return;
      if (this.tool === 'rod') {
        if (this.state.fishing) this.reel();
        else {
          const target = this.fishTarget();
          if (target) this.castAt(target);
          else this.notice('물을 바라보고 던져 보세요.');
        }
        return;
      }
      const mailbox = this.nearMailbox();
      if (mailbox !== null) return void this.mailAction?.(mailbox);
      const hint = this.landHint();
      if (hint) return void this.tend(hint);
      if (this.tool !== 'hand') {
        this.notice(
          this.layout.garden.groundKind(this.state.ground, this.aimCell(), this.worldNow()) === 'seed'
            ? '새싹이 자라고 있어요.'
            : '가꾸고 싶은 땅을 바라봐 주세요.',
        );
        return;
      }
    }
    if (key === undefined) key = this.near();
    if (key === 'hut' && !this.state.start) return void this.enterHut();
    if (key === 'climb' && !this.state.start) return void this.talkToSquirrel();
    if (key === 'shop' && !this.state.start && this.shopAction) return void this.shopAction();
    if (this.owner) {
      if (this.state.start) return void this.locationAction('focus-stop');
      if (key === 'home') return void this.locationAction('home-enter');
      if (key === 'shop') return void this.locationAction('buy-pot');
      if (key === 'pot') return void this.locationAction('place-pot');
    }
    if (key === 'home') {
      this.enterSoloHome();
    } else if (key === 'shop') {
      if (this.state.bought || this.state.potted)
        return void this.notice('이 마을에서는 화분을 하나만 놓을 수 있어요.');
      if (this.state.coins < POT_PRICE)
        return void this.notice(`화분은 ${POT_PRICE}코인. 집에서 잠깐 일하면 코인을 모을 수 있어요.`);
      this.state.coins -= POT_PRICE;
      this.state.bought = true;
      this.save();
      this.notice('화분을 샀어요. 집 앞에 놓을 수 있어요!');
    } else if (key === 'pot') {
      this.state.potted = true;
      this.state.bought = false;
      this.burst(this.places.pot!.x, this.places.pot!.y, 'bloom');
      this.sound.beep(588, 0.09);
      this.save();
      this.notice('집 앞에 화분을 놓았어요!');
    } else if (key === 'plaza') this.toggleChat();
    else this.notice('근처에 할 수 있는 일이 없어요.');
  }

  purchaseFeedback(message: string): void {
    if (this.modal === 'shop') el('shopReceipt').textContent = message;
    else this.notice(message);
  }

  /** Buys one shelf of the shop; online the server decides, solo applies the same rule here. */
  buy(id: string): void {
    if (this.gearMode && this.modal !== 'shop') return;
    if (this.owner) {
      if (this.locationAction('buy', { op: id })) this.purchaseFeedback('구매 확인 중…');
      return;
    }
    const sale = buyItem(this.state, id, this.gearMode, this.worldNow());
    if (!sale.ok) return void this.purchaseFeedback(sale.message);
    this.sound.beep(660, 0.08);
    this.save();
    this.purchaseFeedback(purchaseMessage(sale.item));
  }

  toggleChat(): void {
    if (__IOS_SOLO__) return;
    if (this.arriving || this.modal || this.indoors) return;
    this.friendChat = !this.friendChat;
    if (this.friendChat) this.queued = 0;
  }

  elevationMovement() {
    const elevation = elevationOf(this.layout.terrain);
    return elevation && createElevationMovement(elevation, this.state.ground, (x, y) => this.isClear(x, y));
  }

  get canJump(): boolean {
    return !(
      this.hut ||
      this.climb ||
      this.outdoorMode ||
      this.jumpPending ||
      this.hopVisual ||
      this.riding ||
      this.indoors ||
      this.arriving ||
      this.modal ||
      this.friendChat ||
      (this.owner && this.netStatus !== 'online')
    );
  }

  resetElevationConnection(): void {
    this.moveTrail = [];
    this.elevationSequence = 0;
    this.jumpPending = false;
    this.hopVisual = undefined;
    window.clearTimeout(this.jumpRetry);
  }

  correctElevationPosition(x: number, y: number): void {
    if (!elevationOf(this.layout.terrain) || !Number.isFinite(x) || !Number.isFinite(y)) return;
    this.p = { x, y };
    this.moveTrail = [{ x, y }];
    this.lastPacket = '';
    this.route = [];
    this.target = null;
    this.vx = this.vy = 0;
  }

  private landHop(to: Point): void {
    this.hopVisual = { from: this.p, to, at: this.t };
    this.heading = { x: Math.sign(to.x - this.p.x), y: Math.sign(to.y - this.p.y) };
    this.correctElevationPosition(to.x, to.y);
    this.sound.beep(398, 0.08);
  }

  receiveElevationJump(sequence: number, ok: boolean, x: number, y: number, hunger: number): void {
    if (!this.jumpPending || sequence !== this.elevationSequence || !Number.isFinite(hunger)) return;
    this.jumpPending = false;
    window.clearTimeout(this.jumpRetry);
    if (ok) this.landHop({ x, y });
    else {
      this.correctElevationPosition(x, y);
      this.notice('지금은 뛰어넘을 수 없어요.');
    }
    this.state.hunger = hunger;
    // The authoritative reply is already settled to server time; do not decay it twice.
    this.state.growthAt = this.worldNow();
  }

  jump(to: number, movement: ReturnType<typeof createElevationMovement>): void {
    if (!this.canJump) return;
    const from = cellAt(this.p);
    const landing = movement.jumpLanding(this.p, from, to);
    if (!landing) return;
    this.cancelFishing();
    this.resetIdle();
    this.route = [];
    this.target = null;
    this.vx = this.vy = 0;
    const sequence = ++this.elevationSequence;
    if (this.owner) {
      this.publish(true);
      this.jumpPending = true;
      const packet = { type: 'elevation-jump', from, to, sequence };
      const socket = this.socket;
      this.send(packet);
      // Re-send the exact immutable request, not a second jump. A missing reply
      // reconnects rather than guessing the server sequence or charging locally.
      const retry = (remaining: number): void => {
        this.jumpRetry = window.setTimeout(() => {
          if (!this.jumpPending || socket !== this.socket) return;
          if (remaining === 0) {
            socket?.close();
            return;
          }
          this.send(packet);
          retry(remaining - 1);
        }, 750);
      };
      retry(2);
      return;
    }
    const growth = viewGrowth(this.state, this.worldNow());
    const result = applyElevationMove(
      { cell: from, hunger: growth.hunger, lastSequence: sequence - 1 },
      { sequence, from, to, mode: 'jump' },
      movement.lookup,
      movement.findStair,
    );
    if (!result.result.ok) {
      this.notice('배가 고파서 뛰기 어려워요. 계단으로 가 보세요.');
      return;
    }
    this.state.hunger = result.state.hunger;
    this.state.growthAt = growth.growthAt;
    this.state.affection = growth.affection;
    this.landHop(landing);
    this.save();
  }

  /** Shares my position and look; packets are throttled and deduplicated. */
  publish(force = false): void {
    if (!this.owner || this.indoors || this.jumpPending) return;
    if (!force && Date.now() - this.sentAt < 95) return;
    const elevated = elevationOf(this.layout.terrain);
    const point = elevated
      ? movementPoint(this.p, (x, y) => this.isClear(x, y))
      : { x: Math.round(this.p.x), y: Math.round(this.p.y) };
    const packet = {
      type: 'move',
      ...point,
      ...(this.idle === 'sleeping' ? { sleeping: true } : {}),
      ...(this.riding ? { riding: true } : {}),
      ...(this.petShown ? { pet: true } : {}),
      ...(this.climb
        ? { climb: { x: Math.round(this.climb.x * 100) / 100, y: Math.round(this.climb.y * 100) / 100 } }
        : {}),
    };
    // Deduplicate the destination and state, never the transient path to it.
    const key = JSON.stringify(packet);
    const trail = this.moveTrail;
    this.moveTrail = elevated ? [point] : [];
    if (!force && key === this.lastPacket) return;
    const movement = trail.length > 1 && this.elevationMovement();
    const via = movement && movementTurns(trail, point, movement.segment);
    this.sentAt = Date.now();
    this.lastPacket = key;
    if (this.socket?.readyState === 1) this.socket.send(via ? JSON.stringify({ ...packet, via }) : key);
  }

  send(message: unknown): void {
    if (__IOS_SOLO__) return;
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(message));
  }

  stepButterflies(dt: number, held: boolean): void {
    const walk = this.butterflies;
    if (
      this.arriving ||
      this.hut ||
      this.climb ||
      this.indoors ||
      this.modal ||
      this.friendChat ||
      this.idle !== 'awake' ||
      !this.walkKey ||
      (this.owner && (!this.worldReady || this.netStatus !== 'online'))
    ) {
      walk.pause();
      return;
    }
    const event = walk.step(
      {
        feet: this.p,
        places: this.places,
        day: islandDay(this.worldNow()),
        dt,
        still:
          !held &&
          !this.walked &&
          !this.route.length &&
          !this.state.fishing &&
          !this.outdoorMode &&
          !this.farmSelection,
      },
      this.t,
    );
    if (!event) return;
    const saved = storeObject(this.walkKey, walk.page);
    if (event === 'met') {
      this.sound.chime([587, 740, 880]);
      const name = WINGS[walk.lastGuest]!.name;
      this.notice(
        walk.together
          ? '세 마리가 모였어요! 함께 집까지 걸어가요.'
          : `${name}가 따라와요. 다른 꽃밭에서도 잠시 멈춰 보세요.`,
      );
    } else if (event === 'home') {
      this.sound.chime([523, 659, 784, 1046]);
      this.notice('세 나비가 창가에 자리를 잡았어요.');
    }
    if (!saved) this.notice('나비 산책 기록을 이 기기에 저장하지 못했어요.');
  }

  /** Points `home` and `pot` at my house and stands me at the door. */
  setSlot(n: number): void {
    this.harvestBeat = undefined;
    this.resetIdle();
    this.autoWorking = false;
    this.homePaidAt = 0;
    this.slot = Number.isInteger(n) && villageMap.homes[n] ? n : 0;
    this.restoreButterflies();
    this.places.home = { ...this.homePlace(this.slot), label: '내 집' };
    this.places.pot = { ...this.potPlace(this.slot), label: '화분 자리' };
    this.p = this.layout.walking.arrival(this.places.home!);
    this.heading = { x: 0, y: 1 };
    this.route = [];
    this.target = null;
  }

  private restoreButterflies() {
    const world = this.soloId
      ? `solo:${this.soloId}`
      : this.owner && this.activeRoom
        ? `shared:${this.activeRoom}:${this.slot}`
        : '';
    this.walkKey = world ? `${previewPrefix}deckoland-butterflies:${world}` : '';
    this.butterflies.restore(this.walkKey ? loadObject(this.walkKey) : {});
  }

  /** Home slots taken by the friends, drawn as houses with a decko living in each. */
  npcHomeSlots(): readonly number[] {
    return this.npcs.length ? NPC_HOME_SLOTS : [];
  }

  private spawnNpcs(): void {
    const { walking } = this.layout;
    const free = (x: number, y: number) => walking.footing(x, y, [...this.homeSlots, ...NPC_HOME_SLOTS]);
    const world = { clear: free, random: Math.random };
    this.npcs = NPC_DECKOS.filter((spec) => villageMap.homes[spec.slot]).map((spec) =>
      createNpc(spec, walking.arrival(this.homePlace(spec.slot), free), world),
    );
  }

  /** Let the friends stroll around and in and out of their doors. */
  stepNpcs(dt: number): Point[] {
    if (!this.npcs.length) return [];
    const world = {
      clear: this.elevationMovement()?.walkable ?? ((x: number, y: number) => this.isClear(x, y)),
      random: Math.random,
    };
    return this.npcs.map((npc) => stepNpc(npc, dt, world));
  }

  /** Whether a tap on the ground is on walkable ground (used when resuming). */
  isClear(x: number, y: number): boolean {
    return (
      this.layout.walking.footing(x, y, [...this.homeSlots, ...this.npcHomeSlots()]) &&
      !this.layout.garden.blockedByObject(this.state.ground, x, y)
    );
  }
}
