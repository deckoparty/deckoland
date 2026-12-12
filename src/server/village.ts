// One Durable Object per room code. It owns the village state, settles every
// rule, and relays positions and chat between the sockets joined to it.

import { DurableObject } from 'cloudflare:workers';
import { z } from 'zod';
import { avatarColor } from '../shared/avatar';
import { followClimb, validClimbSpot } from '../shared/climb';
import {
  CHAT_COOLDOWN_MS,
  CHAT_MAX_LENGTH,
  INVITE_PATTERN,
  MAX_HISTORY,
  MAX_MESSAGE_BYTES,
  MAX_PLAYERS,
  NAME_MAX_LENGTH,
  PENDING_JOIN_MS,
  PLAYABLE_DECKOS,
  ROOM_PATTERN,
  TOKEN_BUCKET,
  TOKEN_PATTERN,
  TOKEN_REFILL_PER_MS,
  WORLD_TITLE_MAX_LENGTH,
} from '../shared/content';
import { createElevationMovement, elevationOf } from '../shared/elevation-movement';
import { applyElevationMove } from '../shared/elevation-traversal';
import { cellAt } from '../shared/grid';
import { viewGrowth } from '../shared/growth';
import { DEFAULT_HOME_STYLE, readHomeStyle } from '../shared/house-style';
import { INCOME_MINUTE_MS } from '../shared/income';
import { HARBOR } from '../shared/island';
import { legacyLayout, loadLayout } from '../shared/layout';
import { mailOpen, mailSend } from '../shared/mail';
import { CURRENT_ISLAND_VERSION, hasIslandFinish, newMapRecipe, upgradeMap } from '../shared/map-recipe';
import { allowedVillageOrigin, IOS_ORIGIN } from '../shared/mobile';
import { keepExistingTools } from '../shared/pocket';
import {
  type ActionMessage,
  actionSchema,
  type ChatEntry,
  type ImportVillageMessage,
  importVillageSchema,
  jumpMessage,
  MAX_VILLAGE_IMPORT_BYTES,
  moveFields,
  type PasskeyMode,
  passkeyFinish,
  passkeyStart,
  type ServerMessage,
} from '../shared/protocol';
import { villageMap } from '../shared/village';
import { houseBlocked } from '../shared/walkable';
import { type AccountEnv, type AccountSession, accountFor, accountPattern } from './account';
import { landScope } from './auth-http';
import { VillagePost } from './mail';
import {
  authenticationOptions,
  PASSKEY_SESSION_MS,
  PASSKEY_TIMEOUT_MS,
  passkeyContext,
  registerPasskey,
  registrationOptions,
  verifyPasskey,
} from './passkeys';
import {
  applyAction,
  cleanText,
  closeFocus,
  createProfile,
  isIndoors,
  presence,
  type Space,
  selfState,
  setDoor,
  settleHome,
  type User,
  validPosition,
  worldState,
} from './rules';
import { VillageStore } from './storage';

/** Per-socket state, stored on the hibernating WebSocket. Only token hashes live here. */
interface Attachment {
  room: string;
  joinBy?: number;
  arriveByBoat?: boolean;
  tokens: number;
  updated: number;
  lastChat: number;
  elevationSequence?: number;
  hash?: string;
  player?: User['player'];
  origin?: string;
  // Keep the original attachment and wire names across hibernation and client updates.
  google?: AccountSession;
  scope?: string;
  passkey?: { mode: PasskeyMode; challenge: string; until: number; userHandle?: string };
}

type Connected = User & { ws: WebSocket; attachment: Attachment };

const now = () => Date.now();
const isUpgrade = (request: Request) =>
  request.method === 'GET' && request.headers.get('upgrade')?.toLowerCase() === 'websocket';

export function roomCode(value: unknown): string | null {
  return typeof value === 'string' && ROOM_PATTERN.test(value) ? value.toLowerCase() : null;
}

async function tokenHash(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(token);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('');
}

const PASSKEY_MAX_BYTES = 8192;
const PASSKEY_ERROR = '패스키를 확인하지 못했어요. 다시 시도해 주세요.';
const attachmentOf = (ws: WebSocket): Attachment | null => ws.deserializeAttachment() ?? null;

const joinEnvelope = z.object({ type: z.literal('join') }).passthrough();
const syncEnvelope = z.object({ type: z.literal('sync') }).passthrough();
const moveEnvelope = z.object({ type: z.literal('move') }).passthrough();
const chatEnvelope = z.object({ type: z.literal('chat') }).passthrough();
const chatFields = z.object({ text: z.string() });

type VillageEnv = Env & AccountEnv & { KEEP_LEGACY_ISLANDS?: string; IOS_SIMULATOR?: string };

export class VillageSpace extends DurableObject<VillageEnv> {
  private readonly store: VillageStore;
  private readonly post: VillagePost;
  private layout = legacyLayout;

  private layoutFor(space: Space) {
    this.layout = loadLayout(space.map, this.layout);
    return this.layout;
  }

  constructor(ctx: DurableObjectState, env: VillageEnv) {
    super(ctx, env);
    this.store = new VillageStore(ctx.storage.sql);
    this.post = new VillagePost(ctx.storage.sql);
  }

  private send(ws: WebSocket, value: unknown): void {
    if (ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(value));
    } catch {
      // The socket died between the readiness check and the send.
    }
  }

  private joined(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.deserializeAttachment()?.hash);
  }

  private allUsers(space: Space, skip?: WebSocket): Connected[] {
    const users: Connected[] = [];
    for (const ws of this.joined()) {
      if (ws === skip || ws.readyState !== 1) continue;
      const attachment = ws.deserializeAttachment();
      const profile = space.profiles.find((p) => p.hash === attachment?.hash);
      if (profile && attachment?.player) users.push({ ws, profile, player: attachment.player, attachment });
    }
    return users;
  }

  private actor(ws: WebSocket, space: Space): Connected | null {
    const attachment = ws.deserializeAttachment();
    const profile = space.profiles.find((p) => p.hash === attachment?.hash);
    return profile && attachment?.player ? { ws, profile, player: attachment.player, attachment } : null;
  }

  private share(message: unknown, skip?: WebSocket): void {
    for (const peer of this.joined()) if (peer !== skip) this.send(peer, message);
  }

  private broadcastWorld(space: Space, time: number, skip?: WebSocket): void {
    this.share({ type: 'world', world: worldState(space, time) }, skip);
  }

  /** Ends a finished focus session for this user. Returns true when it just completed. */
  private syncFinish(user: Connected, space: Space, time: number): boolean {
    if (user.profile.busyUntil && time >= user.profile.busyUntil) {
      closeFocus(user.profile, time);
      setDoor(user, this.layoutFor(space).walking);
      user.ws.serializeAttachment(user.attachment);
      return true;
    }
    return false;
  }

  /** Keeps one alarm for the next join deadline or income settlement. */
  private async schedule(afterAlarm = false): Promise<void> {
    const alarm = afterAlarm ? null : await this.ctx.storage.getAlarm();
    const time = now();
    const openPending = this.ctx
      .getWebSockets('pending')
      .filter((ws) => ws.readyState === 1 && !ws.deserializeAttachment()?.hash);
    const space = this.store.read();
    const next = Math.min(
      ...openPending.map((ws) => ws.deserializeAttachment()?.joinBy ?? time),
      ...space.profiles.map((p) => p.busyUntil).filter((t) => t > 0),
      ...this.allUsers(space).flatMap((u) =>
        u.player.autoWorking && u.profile.homePaidAt ? [u.profile.homePaidAt + INCOME_MINUTE_MS] : [],
      ),
    );
    if (Number.isFinite(next) && (alarm === null || next < alarm))
      await this.ctx.storage.setAlarm(Math.max(next, time + 10));
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const room = roomCode(url.searchParams.get('room'));
    if (!room || url.pathname !== '/village' || !isUpgrade(request))
      return new Response('Invalid upgrade', { status: 400 });
    const origin = request.headers.get('origin');
    if (!allowedVillageOrigin(origin, url, this.env.IOS_SIMULATOR === '1'))
      return new Response('Forbidden', { status: 403 });
    const id = request.headers.get('x-deckoland-account');
    const exp = Number(request.headers.get('x-deckoland-account-expiry'));
    const google = id && accountPattern.test(id) && exp * 1000 > now() ? { id, exp } : undefined;
    const scope = google ? await landScope(google.id) : undefined;
    if (this.ctx.getWebSockets().length >= MAX_PLAYERS + 4) return new Response('Room busy', { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], ['pending']);
    pair[1].serializeAttachment({
      room,
      origin: origin === IOS_ORIGIN ? undefined : url.origin,
      google,
      scope,
      joinBy: now() + PENDING_JOIN_MS,
      arriveByBoat: url.searchParams.get('arrival') === 'harbor',
      tokens: TOKEN_BUCKET,
      updated: now(),
      lastChat: 0,
    } satisfies Attachment);
    this.ctx.waitUntil(this.schedule());
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private async join(ws: WebSocket, input: z.infer<typeof joinEnvelope> | ImportVillageMessage): Promise<void> {
    const init = attachmentOf(ws);
    const imported = input.type === 'import-village' ? input : undefined;
    const joining = input.type === 'join' ? input : undefined;
    const name = cleanText(input.name, NAME_MAX_LENGTH);
    if (!init || init.hash || !name || roomCode(input.room) !== init.room) {
      ws.close(1008, 'invalid join');
      return;
    }
    if (joining && ('map' in joining || 'carry' in joining)) {
      this.send(ws, { type: 'error', message: '앱을 업데이트한 뒤 마을 공유 전환을 다시 시도해 주세요.' });
      ws.close(1008, 'old import format');
      return;
    }
    const creating = !!imported || joining?.create === true;
    const token = joining?.token;
    const sessionToken = joining?.session;
    const candidate = typeof token === 'string' && TOKEN_PATTERN.test(token) ? token : null;
    const resume = typeof sessionToken === 'string' && TOKEN_PATTERN.test(sessionToken) ? sessionToken : null;
    const fresh = crypto.randomUUID();
    // Hash credentials before touching live state; only hashes are persisted.
    const [supplied, session, generated] = await Promise.all([
      candidate ? tokenHash(candidate) : null,
      resume ? tokenHash(resume) : null,
      tokenHash(fresh),
    ]);

    const attachment = attachmentOf(ws);
    if (ws.readyState !== 1 || !attachment || attachment.hash) return;
    const time = now();
    const space = this.store.read();
    if (INVITE_PATTERN.test(attachment.room) && !space.profiles.length && !creating) {
      this.send(ws, { type: 'error', message: '아직 열리지 않은 마을이에요. 초대 링크를 다시 확인해 주세요.' });
      ws.close(1008, 'space not found');
      return;
    }
    if ((attachment.joinBy ?? 0) < time) {
      ws.close(1008, 'join timeout');
      return;
    }
    const google = this.liveGoogle(attachment);
    const accountOnly = input.account === true;
    let profile = accountOnly
      ? google && space.profiles.find((p) => p.account === google)
      : space.profiles.find(
          (p) => p.hash === supplied || (p.passkeySession?.hash === session && p.passkeySession.until > time),
        );
    // A different tab may have changed the session since the account picker was rendered.
    const changedAccount = input.scope !== undefined && input.scope !== attachment.scope;
    if (accountOnly && (changedAccount || !google || (!profile && joining?.resume === true))) {
      this.send(ws, { type: 'error', message: '이 마을에 연결한 계정으로 다시 로그인해 주세요.' });
      ws.close(1008, 'account required');
      return;
    }
    if (!profile && (joining?.resume === true || sessionToken != null || token != null)) {
      this.send(ws, {
        type: 'error',
        message: '저장된 주민 정보를 확인하지 못했어요. 처음 들어간 브라우저나 패스키로 다시 시도해 주세요.',
      });
      ws.close(1008, 'invalid saved profile');
      return;
    }
    if ((imported || (!profile && creating)) && space.profiles.length) {
      this.send(ws, { type: 'error', message: '이미 만들어진 마을이에요. 새 월드를 다시 만들어 주세요.' });
      ws.close(1008, 'space exists');
      return;
    }
    const first = !profile;
    if (!profile) {
      if (!space.profiles.length) space.title = cleanText(input.title, WORLD_TITLE_MAX_LENGTH) ?? `${name}의 마을`;
      // Explicit creation of an empty space is the only time its geography can change.
      if (!space.profiles.length && creating) {
        space.map = imported
          ? (imported.map ?? undefined)
          : newMapRecipe(this.env.KEEP_LEGACY_ISLANDS === '1' ? 1 : CURRENT_ISLAND_VERSION);
      }
      const willUpgrade =
        this.env.KEEP_LEGACY_ISLANDS !== '1' &&
        space.profiles.length > 0 &&
        !hasIslandFinish(space.map) &&
        this.allUsers(space).length === 0;
      profile = createProfile(generated, space.profiles.length, name, willUpgrade || hasIslandFinish(space.map));
      if (imported) {
        const { ground, ...mine } = imported.carry;
        space.ground = ground;
        Object.assign(profile, mine, { growthAt: time });
      }
      if (typeof input.kind === 'string' && PLAYABLE_DECKOS.some((kind) => kind === input.kind))
        profile.kind = input.kind;
      profile.color = avatarColor(input.color, profile.kind);
      const style = readHomeStyle(input.homeStyle);
      profile.homeStyle = imported ? style : (style ?? DEFAULT_HOME_STYLE);
      if (accountOnly && google) profile.account = google;
    }
    // Imports need a durable local fallback before the browser hides the original,
    // even if indexing the imported world in the Google account hasn't finished yet.
    this.admit(ws, attachment, space, profile, {
      first,
      token: imported ? fresh : accountOnly ? null : first ? fresh : candidate,
    });
  }

  private admit(
    ws: WebSocket,
    attachment: Attachment,
    space: Space,
    profile: User['profile'],
    { first = false, token = null, session }: { first?: boolean; token?: string | null; session?: string },
  ): void {
    const time = now();
    const active = this.allUsers(space);
    if (active.some((x) => x.profile.hash === profile.hash)) {
      this.send(ws, {
        type: 'error',
        message: '다른 탭이나 기기에서 이 집을 사용 중이에요. 거기서 마을을 나간 뒤 다시 들어와 주세요.',
      });
      ws.close(1008, 'profile active');
      return;
    }
    if ((first && space.profiles.length >= MAX_PLAYERS) || active.length >= MAX_PLAYERS) {
      this.send(ws, { type: 'error', message: `이 마을은 주민 ${MAX_PLAYERS}명이 모두 찼어요.` });
      ws.close(1008, 'room full');
      return;
    }
    // Do not switch terrain underneath any connected browser. Both passwordless
    // resumes and normal joins reach this point; the empty-room upgrade is atomic.
    const upgrading =
      active.length === 0 &&
      space.profiles.length > 0 &&
      !hasIslandFinish(space.map) &&
      this.env.KEEP_LEGACY_ISLANDS !== '1';
    if (upgrading) {
      space.map = upgradeMap(space.map);
      for (const resident of space.profiles) resident.pocket = keepExistingTools(resident.pocket);
    }
    const byBoat = attachment.arriveByBoat && space.profiles.length > 0;
    delete attachment.arriveByBoat;
    if (first) space.profiles.push(profile);
    const expired = profile.busyUntil > 0;
    const changed = first || expired || upgrading;
    profile.fishing = null;
    closeFocus(profile, time, true);
    // Staying at home belongs to a live play session. Never resume the old clock
    // after a disconnect or unexpected worker restart without a live socket.
    profile.homePaidAt = 0;
    if (changed) space.rev++;
    this.store.write(space);
    if (profile.account && profile.account === this.liveGoogle(attachment)) {
      this.ctx.waitUntil(
        this.rememberWorld(attachment.room, space, profile).catch(() => {
          console.warn('Account world index update failed; will retry on re-entry.');
        }),
      );
    }

    attachment.hash = profile.hash;
    attachment.player = { id: crypto.randomUUID() };
    delete attachment.joinBy;
    delete attachment.passkey;
    const user: Connected = { ws, profile, player: attachment.player, attachment };
    const joinedLayout = this.layoutFor(space);
    const { walking } = joinedLayout;
    // Accept a travel mode, never client coordinates. Both welcome and presence
    // must use the same point before the first movement is validated.
    if (byBoat) {
      const slots = space.profiles.map((p) => p.slot);
      const landing = walking.arrival(
        HARBOR,
        (x, y) => walking.clear(x, y, slots) && !joinedLayout.garden.blockedByObject(space.ground, x, y),
      );
      Object.assign(user.player, landing);
    } else setDoor(user, walking);
    ws.serializeAttachment(attachment);

    this.send(ws, {
      type: 'welcome',
      id: attachment.player.id,
      slot: profile.slot,
      token,
      ...(session ? { session } : {}),
      peers: active.map((x) => presence(x, time)),
      messages: space.messages,
      map: space.map,
      ...(elevationOf(joinedLayout.terrain) && user.player.x !== undefined && user.player.y !== undefined
        ? { position: { x: user.player.x, y: user.player.y } }
        : {}),
      self: selfState(profile, time),
      world: worldState(space, time),
    } satisfies ServerMessage);
    this.send(ws, {
      type: 'google-linked',
      linked: !!profile.account && profile.account === this.liveGoogle(attachment),
    });
    this.send(ws, { type: 'mail-unread', count: this.post.unread(profile.hash) } satisfies ServerMessage);
    if (changed) this.broadcastWorld(space, time, ws);
    if (first) {
      // A walker on a newly built footprint stands just outside it, rather than getting stuck indoors.
      const slots = space.profiles.map((p) => p.slot);
      for (const peer of active) {
        const { x, y } = peer.player;
        if (x == null || y == null || !houseBlocked(x, y, [profile.slot])) continue;
        Object.assign(
          peer.player,
          walking.arrival({ x, y }, (a, b) => walking.clear(a, b, slots)),
        );
        peer.ws.serializeAttachment(peer.attachment);
        this.share({ type: 'presence', ...presence(peer, time) }, peer.ws);
      }
    }
    this.share({ type: 'presence', ...presence(user, time) }, ws);
    this.ctx.waitUntil(this.schedule());
  }

  private passkeyError(ws: WebSocket, message = PASSKEY_ERROR): void {
    this.send(ws, { type: 'passkey-error', message });
  }

  private async beginPasskey(ws: WebSocket, init: Attachment, mode: PasskeyMode): Promise<void> {
    const context = init.origin && passkeyContext(init.origin);
    if (!context || (mode === 'register') !== !!init.hash) return this.passkeyError(ws);
    if (!init.hash && (init.passkey || (init.joinBy ?? 0) < now())) return this.passkeyError(ws);
    const space = this.store.read();
    const profile = space.profiles.find((p) => p.hash === init.hash);
    const keys = space.profiles.flatMap((p) => (p.passkey ? [p.passkey] : []));
    if (mode === 'register' && !profile) return this.passkeyError(ws);
    if (mode === 'sign-in' && !keys.length)
      return this.passkeyError(ws, '이 마을에 등록된 패스키가 없어요. 기존 기기에서 먼저 등록해 주세요.');

    const options = profile
      ? await registrationOptions(context, profile.name, init.room, profile.slot)
      : await authenticationOptions(context, keys);
    const attachment = attachmentOf(ws);
    if (ws.readyState !== 1 || !attachment || attachment.hash !== init.hash) return;
    const until = now() + PASSKEY_TIMEOUT_MS + 5_000;
    if (!attachment.hash) attachment.joinBy = until;
    attachment.passkey = {
      mode,
      challenge: options.challenge,
      until,
      ...('user' in options ? { userHandle: options.user.id } : {}),
    };
    ws.serializeAttachment(attachment);
    this.send(ws, { type: 'passkey-options', mode, options });
    if (!attachment.hash) this.ctx.waitUntil(this.schedule());
  }

  private async finishPasskey(
    ws: WebSocket,
    init: Attachment,
    response: z.infer<typeof passkeyFinish>['response'],
  ): Promise<void> {
    const attempt = init.passkey;
    const context = init.origin && passkeyContext(init.origin);
    if (!attempt || !context || attempt.until < now()) return this.passkeyError(ws);
    delete init.passkey;
    ws.serializeAttachment(init); // Consume before awaiting verification; challenges are single-use.
    const before = this.store.read();
    if (attempt.mode === 'register' && init.hash && attempt.userHandle) {
      const original = before.profiles.find((p) => p.hash === init.hash);
      if (!original) return this.passkeyError(ws);
      const session = crypto.randomUUID();
      const [key, hash] = await Promise.all([
        registerPasskey(context, attempt.challenge, attempt.userHandle, response),
        tokenHash(session),
      ]);
      const live = attachmentOf(ws);
      if (!key || ws.readyState !== 1 || live?.hash !== init.hash || live.passkey) return this.passkeyError(ws);
      const next = this.store.read();
      const profile = next.profiles.find((p) => p.hash === init.hash);
      if (
        !profile ||
        profile.passkey?.id !== original.passkey?.id ||
        next.profiles.some((p) => p.passkey?.id === key.id)
      )
        return this.passkeyError(ws);
      profile.passkey = key;
      profile.passkeySession = { hash, until: now() + PASSKEY_SESSION_MS };
      this.store.write(next);
      this.send(ws, { type: 'passkey-saved', session });
      return;
    }
    if (attempt.mode !== 'sign-in' || init.hash) return this.passkeyError(ws);
    const original = before.profiles.find((p) => p.passkey?.id === response.id);
    if (!original?.passkey) return this.passkeyError(ws);
    const session = crypto.randomUUID();
    const [counter, hash] = await Promise.all([
      verifyPasskey(context, attempt.challenge, original.passkey, response),
      tokenHash(session),
    ]);
    const live = attachmentOf(ws);
    if (counter === null || ws.readyState !== 1 || !live || live.hash || live.passkey || attempt.until < now())
      return this.passkeyError(ws);
    const space = this.store.read();
    const profile = space.profiles.find((p) => p.hash === original.hash);
    if (!profile?.passkey || profile.passkey.id !== response.id || profile.passkey.counter !== original.passkey.counter)
      return this.passkeyError(ws);
    profile.passkey.counter = counter;
    profile.passkeySession = { hash, until: now() + PASSKEY_SESSION_MS };
    this.admit(ws, live, space, profile, { session });
  }

  private liveGoogle(attachment: Attachment): string | undefined {
    return attachment.google && attachment.google.exp * 1000 > now() ? attachment.google.id : undefined;
  }

  private async rememberWorld(room: string, space: Space, profile: User['profile']): Promise<void> {
    if (!profile.account) return;
    await accountFor(this.env, profile.account).remember({
      id: room,
      title: space.title || `${profile.name}의 마을`,
      name: profile.name,
      founder: profile.slot === 0,
    });
  }

  private async linkGoogle(ws: WebSocket, space: Space, user: Connected): Promise<void> {
    const id = this.liveGoogle(user.attachment);
    if (
      !id ||
      (user.profile.account && user.profile.account !== id) ||
      space.profiles.some((resident) => resident !== user.profile && resident.account === id)
    ) {
      this.send(ws, { type: 'google-linked', linked: false, error: '이 주민을 이 계정에 연결할 수 없어요.' });
      return;
    }
    user.profile.account = id;
    this.store.write(space);
    try {
      await this.rememberWorld(user.attachment.room, space, user.profile);
      this.send(ws, { type: 'google-linked', linked: true });
    } catch {
      this.send(ws, {
        type: 'google-linked',
        linked: false,
        error: '목록에 저장하지 못했어요. 연결을 다시 눌러 주세요.',
      });
    }
  }

  private handleMessageSync(ws: WebSocket, user: Connected, space: Space): void {
    const time = now();
    const completed = this.syncFinish(user, space, time);
    if (completed) space.rev++;
    const legacyPaid = closeFocus(user.profile, time);
    const homePaid = !!user.player.autoWorking && settleHome(user.profile, time);
    if (completed || legacyPaid || homePaid) this.store.write(space);
    if (user.player.autoWorking) this.ctx.waitUntil(this.schedule());
    this.send(ws, { type: 'state', self: selfState(user.profile, time, user.player), world: worldState(space, time) });
    if (completed) {
      this.share({ type: 'presence', ...presence(user, time) }, ws);
      this.broadcastWorld(space, time);
    }
  }

  private handleAction(ws: WebSocket, user: Connected, space: Space, input: ActionMessage): void {
    const time = now();
    const { profile, player } = user;
    const replay = profile.receipts.find((r) => r.id === input.id);
    if (replay) {
      this.send(ws, { type: 'result', ...replay, self: selfState(profile, time, player) });
      return;
    }
    const occupants =
      input.action === 'tend'
        ? this.allUsers(space, ws).flatMap((other) => {
            const { x, y } = other.player;
            return isIndoors(other, time) || x == null || y == null ? [] : [{ x, y }];
          })
        : [];
    const { result, refreshPresence, publicChanged, effect } = applyAction(
      user,
      space,
      input,
      time,
      occupants,
      this.layoutFor(space),
    );
    this.store.write(space);
    if (refreshPresence) ws.serializeAttachment(user.attachment);
    this.send(ws, { type: 'result', ...result, self: selfState(profile, time, player) });
    if (refreshPresence) this.share({ type: 'presence', ...presence(user, time) }, ws);
    if (publicChanged) this.broadcastWorld(space, time);
    if (effect && !isIndoors(user, time) && player.x != null && Number.isFinite(player.x) && player.y != null) {
      this.share({
        type: 'effect',
        action: input.action,
        id: input.id,
        actorId: player.id,
        name: profile.name,
        x: player.x,
        y: player.y,
        ...(input.action === 'plant' || input.action === 'harvest' ? { index: input.index } : {}),
      });
    }
    if (result.ok && refreshPresence) this.ctx.waitUntil(this.schedule());
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    let attachment = attachmentOf(ws);
    if (!attachment) return;
    const time = now();
    attachment.tokens = Math.min(
      TOKEN_BUCKET,
      attachment.tokens + Math.max(0, time - attachment.updated) * TOKEN_REFILL_PER_MS,
    );
    attachment.updated = time;
    const bytes = typeof raw === 'string' ? new TextEncoder().encode(raw).length : Infinity;
    const pending = !attachment.hash && time <= (attachment.joinBy ?? 0);
    const limit = pending ? MAX_VILLAGE_IMPORT_BYTES : PASSKEY_MAX_BYTES;
    if (typeof raw !== 'string' || bytes > limit || attachment.tokens < 1) {
      ws.close(1008, 'invalid message rate or size');
      return;
    }
    attachment.tokens--;
    ws.serializeAttachment(attachment);

    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      ws.close(1007, 'invalid message');
      return;
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return;
    if (pending && 'type' in input && input.type === 'import-village') {
      const imported = importVillageSchema.safeParse(input);
      if (imported.success) await this.join(ws, imported.data);
      else {
        this.send(ws, { type: 'error', message: '혼자 마을 저장을 확인하지 못했어요. 원래 마을은 그대로 있어요.' });
        ws.close(1008, 'invalid village import');
      }
      return;
    }
    const finish = passkeyFinish.safeParse(input);
    if (bytes > PASSKEY_MAX_BYTES || (bytes > MAX_MESSAGE_BYTES && !finish.success)) {
      ws.close(1008, 'invalid message size');
      return;
    }
    const start = passkeyStart.safeParse(input);
    if (start.success || finish.success) {
      try {
        if (start.success) await this.beginPasskey(ws, attachment, start.data.mode);
        else if (finish.success) await this.finishPasskey(ws, attachment, finish.data.response);
      } catch {
        this.passkeyError(ws);
      }
      return;
    }

    if (!attachment.hash) {
      const join = joinEnvelope.safeParse(input);
      if (!join.success) {
        ws.close(1008, 'join first');
        return;
      }
      await this.join(ws, join.data);
      return;
    }

    const space = this.store.read();
    const user = this.actor(ws, space);
    if (!user) {
      ws.close(1008, 'invalid identity');
      return;
    }
    attachment = user.attachment;
    const { player } = user;

    if ('type' in input && input.type === 'google-link') {
      if ('scope' in input && input.scope !== attachment.scope) {
        this.send(ws, {
          type: 'google-linked',
          linked: false,
          error: '로그인한 계정이 바뀌었어요. 월드 목록에서 다시 열어 주세요.',
        });
        return;
      }
      await this.linkGoogle(ws, space, user);
      return;
    }

    if (syncEnvelope.safeParse(input).success) {
      this.handleMessageSync(ws, user, space);
      return;
    }
    if ('type' in input && input.type === 'elevation-jump') {
      const jump = jumpMessage.safeParse(input);
      const layout = this.layoutFor(space);
      const elevation = elevationOf(layout.terrain);
      if (!jump.success || !elevation || player.x === undefined || player.y === undefined) return;
      const x = player.x;
      const y = player.y;
      const intent = jump.data;
      const sequence = attachment.elevationSequence ?? 0;
      const growth = viewGrowth(user.profile, time);
      // The receipt is persisted with the debit. A retry after a hibernation/write boundary
      // reconciles the attachment rather than charging the same successful hop a second time.
      const receipt = user.profile.elevationDebits?.find((entry) => entry.actorId === player.id);
      if (receipt && intent.sequence <= receipt.sequence) {
        if (sequence < receipt.sequence) {
          attachment.elevationSequence = receipt.sequence;
          player.x = receipt.x;
          player.y = receipt.y;
          ws.serializeAttachment(attachment);
        }
        this.send(ws, {
          type: 'elevation-jump-result',
          sequence: intent.sequence,
          ok: receipt.sequence === intent.sequence && receipt.from === intent.from && receipt.to === intent.to,
          x: player.x,
          y: player.y,
          hunger: growth.hunger,
        });
        return;
      }
      const slots = space.profiles.map((profile) => profile.slot);
      const movement = createElevationMovement(
        elevation,
        space.ground,
        (a, b) => layout.walking.footing(a, b, slots) && !layout.garden.blockedByObject(space.ground, a, b),
      );
      const landing =
        !isIndoors(user, time) && !player.riding && intent.sequence === sequence + 1
          ? movement.jumpLanding({ x, y }, intent.from, intent.to)
          : undefined;
      const jumpResult =
        landing &&
        applyElevationMove(
          { cell: cellAt({ x, y }), hunger: growth.hunger, lastSequence: sequence },
          { ...intent, mode: 'jump' },
          movement.lookup,
          movement.findStair,
        );
      const landed = landing && jumpResult?.result.ok && jumpResult.result.kind === 'jump';
      if (intent.sequence === sequence + 1) attachment.elevationSequence = intent.sequence;
      if (landed && jumpResult) {
        user.profile.hunger = jumpResult.state.hunger;
        user.profile.growthAt = growth.growthAt;
        user.profile.affection = growth.affection;
        player.x = landing.x;
        player.y = landing.y;
        delete player.sleeping;
        user.profile.elevationDebits = [
          ...(user.profile.elevationDebits ?? []).filter((entry) => entry.actorId !== player.id).slice(-11),
          {
            actorId: player.id,
            sequence: intent.sequence,
            from: intent.from,
            to: intent.to,
            x: landing.x,
            y: landing.y,
          },
        ];
        this.store.write(space);
        this.share({ type: 'presence', ...presence(user, time) }, ws);
      }
      ws.serializeAttachment(attachment);
      this.send(ws, {
        type: 'elevation-jump-result',
        sequence: intent.sequence,
        ok: Boolean(landed),
        x: player.x,
        y: player.y,
        hunger: landed ? user.profile.hunger : growth.hunger,
      });
      return;
    }
    if (moveEnvelope.safeParse(input).success) {
      const move = moveFields.safeParse(input);
      if (isIndoors(user, time) || !move.success) return;
      const { x: rawX, y: rawY, sleeping = false } = move.data;
      // Only a resident who bought a cart can be shown riding one.
      const riding = !!move.data.riding && user.profile.pocket.carts > 0;
      // Likewise the chameleon on the head.
      const pet = !!move.data.pet && user.profile.pocket.chameleons > 0;
      // A spot on the tree counts only for a climb the server let start, and stays on the tree.
      const spot = move.data.climb;
      const climbing = !!player.climb && !!spot && validClimbSpot(spot.x, spot.y);
      const cx = climbing ? Math.round(spot.x * 100) / 100 : 0;
      const cy = climbing ? Math.round(spot.y * 100) / 100 : 0;
      if (
        !validPosition(rawX, villageMap.bounds.x, villageMap.width) ||
        !validPosition(rawY, villageMap.bounds.y, villageMap.bounds.y + villageMap.bounds.h)
      )
        return;
      const x = Math.round(rawX * 10) / 10;
      const y = Math.round(rawY * 10) / 10;
      const layout = this.layoutFor(space);
      const elevation = elevationOf(layout.terrain);
      if (elevation && player.x !== undefined && player.y !== undefined && (player.x !== x || player.y !== y)) {
        const slots = space.profiles.map((profile) => profile.slot);
        const movement = createElevationMovement(
          elevation,
          space.ground,
          (a, b) => layout.walking.clear(a, b, slots) && !layout.garden.blockedByObject(space.ground, a, b),
        );
        // One distance budget and one commit for the whole walk, not per turn.
        let remaining = 240;
        let from = { x: player.x, y: player.y };
        for (const to of [...(move.data.via ?? []), { x, y }]) {
          remaining -= Math.hypot(to.x - from.x, to.y - from.y);
          if (remaining < 0 || !movement.segment(from, to)) {
            this.send(ws, { type: 'elevation-position', x: player.x, y: player.y });
            return;
          }
          from = to;
        }
      }
      if (
        houseBlocked(
          x,
          y,
          space.profiles.map((p) => p.slot),
        ) ||
        (player.x === x &&
          player.y === y &&
          !!player.sleeping === sleeping &&
          !!player.riding === riding &&
          !!player.pet === pet &&
          climbing === !!player.climb &&
          (!climbing || (player.climb!.x === cx && player.climb!.y === cy)))
      )
        return;
      player.x = x;
      player.y = y;
      player.sleeping = sleeping;
      if (riding) player.riding = true;
      else delete player.riding;
      if (pet) player.pet = true;
      else delete player.pet;
      if (climbing) followClimb(player.climb!, cx, cy, time);
      else delete player.climb;
      ws.serializeAttachment(attachment);
      this.share({ type: 'presence', ...presence(user, time) }, ws);
      return;
    }
    if (chatEnvelope.safeParse(input).success) {
      const chat = chatFields.safeParse(input);
      const text = chat.success ? cleanText(chat.data.text, CHAT_MAX_LENGTH) : null;
      if (!text || player.autoWorking || time - attachment.lastChat < CHAT_COOLDOWN_MS) return;
      attachment.lastChat = time;
      ws.serializeAttachment(attachment);
      const entry: ChatEntry = { type: 'chat', id: player.id, name: user.profile.name, text, sentAt: time };
      space.messages = [...space.messages.slice(-(MAX_HISTORY - 1)), entry];
      this.store.write(space);
      this.share(entry);
      return;
    }
    const mail = mailOpen.or(mailSend).safeParse(input);
    if (mail.success) {
      // Commit the letter, transfer key and both inventories together before notifying either player.
      const { reply, recipient, transferred } = this.ctx.storage.transactionSync(() => {
        const delivery = this.post.handle(mail.data, user, space, time);
        if (delivery.transferred) this.store.write(space);
        return delivery;
      });
      if (recipient) {
        for (const member of this.allUsers(space)) {
          const hash = member.profile.hash;
          if (transferred && (hash === recipient || hash === user.profile.hash)) {
            this.send(member.ws, {
              type: 'state',
              self: selfState(member.profile, time, member.player),
              world: worldState(space, time),
            } satisfies ServerMessage);
          }
          if (hash === recipient) {
            this.send(member.ws, { type: 'mail-unread', count: this.post.unread(recipient) } satisfies ServerMessage);
          }
        }
      }
      this.send(ws, reply);
      return;
    }
    const action = actionSchema.safeParse(input);
    if (action.success) this.handleAction(ws, user, space, action.data);
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    const attachment = ws.deserializeAttachment();
    if (attachment?.player?.id) this.share({ type: 'leave', id: attachment.player.id }, ws);
    if (attachment?.player?.autoWorking) {
      const space = this.store.read();
      const user = this.actor(ws, space);
      if (user?.profile.homePaidAt && !this.allUsers(space, ws).some((other) => other.profile === user.profile)) {
        settleHome(user.profile, now());
        user.profile.homePaidAt = 0;
        this.store.write(space);
      }
    }
    if (code !== 1006) {
      try {
        ws.close(code === 1000 || code >= 3000 ? code : undefined, code === 1000 ? reason : undefined);
      } catch {
        // Already closed.
      }
    }
  }

  override webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, 'socket error');
    } catch {
      // Already closed.
    }
  }

  override async alarm(): Promise<void> {
    const time = now();
    for (const ws of this.ctx.getWebSockets('pending')) {
      const attachment = ws.deserializeAttachment();
      if (ws.readyState === 1 && !attachment?.hash && time >= (attachment?.joinBy ?? 0)) ws.close(1008, 'join timeout');
    }
    const space = this.store.read();
    const expired = space.profiles.filter((p) => p.busyUntil > 0 && time >= p.busyUntil);
    if (expired.length) {
      const users = this.allUsers(space);
      for (const p of expired) {
        closeFocus(p, time);
        const user = users.find((x) => x.profile.hash === p.hash);
        if (user) {
          user.attachment = user.ws.deserializeAttachment();
          user.player = user.attachment.player ?? user.player;
          setDoor(user, this.layoutFor(space).walking);
          user.ws.serializeAttachment(user.attachment);
        }
      }
      space.rev++;
      this.store.write(space);
      const world = worldState(space, time);
      for (const user of users.filter((x) => expired.includes(x.profile))) {
        this.send(user.ws, { type: 'state', self: selfState(user.profile, time), world });
        this.share({ type: 'presence', ...presence(user, time) }, user.ws);
      }
      this.broadcastWorld(space, time);
    }
    const paid = this.allUsers(space).filter((user) => user.player.autoWorking && settleHome(user.profile, time));
    if (paid.length) {
      this.store.write(space);
      const world = worldState(space, time);
      for (const user of paid)
        this.send(user.ws, { type: 'state', self: selfState(user.profile, time, user.player), world });
    }
    await this.schedule(true);
  }
}
