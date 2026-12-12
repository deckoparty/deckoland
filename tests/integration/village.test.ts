// Integration test against a real local Wrangler / workerd process (Durable Objects + SQLite).
// Set DECKO_TEST_ORIGIN to run against an already running server instead of spawning one.
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { connect as netConnect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SignJWT } from 'jose';
import type { AccountState } from '../../src/shared/account';
import { CLIMB_NPC } from '../../src/shared/climb';
import { GROW_MS, MAX_MESSAGE_BYTES, MAX_PLAYERS } from '../../src/shared/content';
import { farmWeather } from '../../src/shared/farm-weather';
import { CROP_IDS, CROPS } from '../../src/shared/farming';
import { FISH, type FishId } from '../../src/shared/fishing';
import { cellAt, cellCenter, type GroundState } from '../../src/shared/gardening';
import { loadLayout } from '../../src/shared/layout';
import { houseMailbox, type Letter } from '../../src/shared/mail';
import { type MapRecipe, mapRecipeSchema } from '../../src/shared/map-recipe';
import { type Pocket, starterPocket } from '../../src/shared/pocket';
import { type ImportVillageMessage, MAX_VILLAGE_IMPORT_BYTES } from '../../src/shared/protocol';
import { islandDay, islandSeason } from '../../src/shared/seasons';
import { TERRAIN_PRESETS } from '../../src/shared/terrain-presets';
import { HOME_SPOTS, villageMap } from '../../src/shared/village';
import { deliveredCode } from '../email-outbox';

const root = fileURLToPath(new URL('../..', import.meta.url));
const tmp = await mkdtemp(path.join(tmpdir(), 'decko-wrangler-'));
const staticFixture = path.join(tmp, 'assets');
await mkdir(staticFixture);
const sessionKey = 'test-fixture-never-use-this-in-production';
const supplied = process.env.DECKO_TEST_ORIGIN;
const port = Number(process.env.DECKO_TEST_PORT || 8896);
const origin = supplied || `http://127.0.0.1:${port}`;
const log: string[] = [];
let worker: ReturnType<typeof Bun.spawn> | null = null;
let workerLegacy: boolean;
const opened: WebSocket[] = [];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Collects a child process's output so failures can show Wrangler's log. */
async function pump(stream: ReadableStream<Uint8Array> | number | undefined, into: string[]): Promise<void> {
  if (!stream || typeof stream === 'number') return;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      into.push(decoder.decode());
      return;
    }
    into.push(decoder.decode(value, { stream: true }));
  }
}
const code = randomUUID().replaceAll('-', '');
const otherCode = randomUUID().replaceAll('-', '');

async function start(legacy = true): Promise<void> {
  if (supplied) return;
  if (worker?.exitCode === null) {
    if (workerLegacy === legacy) return;
    await stop();
  }
  workerLegacy = legacy;
  log.length = 0;
  worker = Bun.spawn(
    [
      'node',
      path.join(root, 'node_modules/wrangler/bin/wrangler.js'),
      'dev',
      '--local',
      '--infer-origin-from-routes=false',
      // This suite only talks to the Durable Object. No generated client bundle is needed.
      '--assets',
      staticFixture,
      '--ip',
      '127.0.0.1',
      '--var',
      'GOOGLE_CLIENT_ID:fixture.apps.googleusercontent.com',
      '--var',
      'GOOGLE_CLIENT_SECRET:fixture',
      '--var',
      `ACCOUNT_SESSION_KEY:${sessionKey}`,
      ...(legacy ? ['--var', 'KEEP_LEGACY_ISLANDS:1'] : []),
      '--port',
      String(port),
      '--inspector-port',
      String(port + 1000),
      '--persist-to',
      path.join(tmp, 'state'),
    ],
    {
      cwd: root,
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', XDG_CONFIG_HOME: path.join(tmp, 'config') },
      stdout: 'pipe',
      stderr: 'pipe',
    },
  );
  void pump(worker.stdout, log);
  void pump(worker.stderr, log);
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (worker.exitCode !== null || Date.now() > deadline) throw new Error(`Wrangler failed: ${log.join('')}`);
    try {
      const r = await fetch(`${origin}/village?room=${code}`, { signal: AbortSignal.timeout(600) });
      if (r.status === 426) return;
    } catch {
      // Not up yet.
    }
    await wait(180);
  }
}

async function stop(): Promise<void> {
  for (const ws of opened.splice(0)) ws.close();
  if (worker && worker.exitCode === null) {
    worker.kill('SIGTERM');
    await worker.exited;
  }
  worker = null;
}

interface Inbox {
  [type: string]: unknown;
}

interface Welcome extends Inbox {
  slot: number;
  id: string;
  token: string;
  map?: MapRecipe;
  peers: { id: string; busy: boolean; x?: number; y?: number; hash?: string; token?: string; autoWorking?: boolean }[];
  self: {
    name: string;
    kind: string;
    color: string;
    fish: number;
    catches: Partial<Record<FishId, number>>;
    pocket: Pocket;
    coins: number;
    focusStarted: number;
    xp?: number;
    autoWorking?: boolean;
    roof: string;
  };
  world: {
    title: string;
    plots: number[];
    ground: GroundState;
    homes: { slot: number; name: string; roof: string; decor: string; potted: boolean; homeStyle?: string }[];
  };
  messages: { text: string; sentAt?: number }[];
}

function connect(
  room: string,
  name: string,
  token: string | null,
  kind?: string,
  create = false,
  title?: string,
  options: {
    cookie?: string;
    account?: boolean;
    resume?: boolean;
    extraHeaders?: Record<string, string>;
    homeStyle?: unknown;
    initial?: object;
  } = {},
) {
  // Bun's WebSocket accepts a headers option (the DOM type only lists subprotocols).
  const ws = new WebSocket(`${origin.replace(/^http/, 'ws')}/village?room=${encodeURIComponent(room)}`, {
    headers: { Origin: origin, ...(options.cookie ? { Cookie: options.cookie } : {}), ...options.extraHeaders },
  } as unknown as string[]);
  opened.push(ws);
  const inbox: Inbox[] = [];
  ws.addEventListener('error', () => {});
  ws.addEventListener('message', (event) => inbox.push(JSON.parse(String(event.data))));
  const send = (o: unknown) => ws.send(JSON.stringify(o));
  const get = async <T extends Inbox>(
    type: string,
    where: (m: T) => boolean = () => true,
    timeout = 6500,
  ): Promise<T> => {
    const deadline = Date.now() + timeout;
    for (;;) {
      const i = inbox.findIndex((m) => m.type === type && where(m as T));
      if (i >= 0) return inbox.splice(i, 1)[0] as T;
      if (Date.now() > deadline) throw new Error(`Timeout ${type} ${JSON.stringify(inbox)}`);
      await wait(12);
    }
  };
  ws.addEventListener('open', () =>
    send(
      options.initial ?? {
        type: 'join',
        room,
        name,
        token,
        kind,
        create,
        title,
        account: options.account,
        resume: options.resume,
        homeStyle: options.homeStyle,
      },
    ),
  );
  return {
    ws,
    inbox,
    send,
    get,
    move: (x: number, y: number) => send({ type: 'move', x, y }),
    action(id: string, action: string, extra: Record<string, unknown> = {}) {
      send({ type: 'action', id, action, ...extra });
      return get<{
        id: string;
        ok: boolean;
        self: Welcome['self'] & { fishing: { biteAt: number; species: FishId } | null };
      }>('result', (m) => m.id === id);
    },
  };
}

/** Sends a raw WebSocket upgrade and resolves the HTTP status the server answered with. */
function rawUpgrade(pathname: string, originHeader: string): Promise<number> {
  const url = new URL(origin);
  return new Promise((resolve, reject) => {
    const socket = netConnect({ host: url.hostname, port: Number(url.port || 80) }, () => {
      socket.write(
        `GET ${pathname} HTTP/1.1\r\nHost: ${url.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: ${originHeader}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`,
      );
    });
    socket.once('data', (chunk) => {
      const match = /HTTP\/1\.1 (\d{3})/.exec(String(chunk));
      socket.destroy();
      if (match) resolve(Number(match[1]));
      else reject(new Error(`No status line: ${String(chunk)}`));
    });
    socket.once('error', reject);
  });
}

const closed = (ws: WebSocket) => new Promise<void>((resolve) => ws.addEventListener('close', () => resolve()));

test('village Durable Object: rules, persistence, recovery and isolation', async () => {
  await start();

  // Handshake gates at the worker.
  expect(await rawUpgrade(`/village?room=${code}`, 'http://invalid.example')).toBe(403);
  expect(await rawUpgrade('/village?room=bad%20room', origin)).toBe(400);
  expect((await fetch(`${origin}/village?room=${code}`)).status).toBe(426);

  const notCreated = connect(code, '첫 주민', null);
  expect((await notCreated.get<{ message: string }>('error')).message).toContain('아직 열리지 않은 마을이에요');
  const a = connect(code, '덱코', null, undefined, true, '봄 강변');
  const A: Welcome = await a.get('welcome');
  expect(A.slot).toBe(0);
  expect(A.world.homes.map((home) => home.name)).toEqual(['덱코']);
  expect(A.world.title).toBe('봄 강변');
  const recipe = mapRecipeSchema.parse(A.map);
  const { terrain, garden: layout, walking } = loadLayout(recipe);

  // Room codes are case-insensitive; the second player gets the next house and sees the first.
  const b = connect(code.toUpperCase(), '민트', null, 'green');
  const B: Welcome = await b.get('welcome');
  expect(B.slot).toBe(1);
  expect(B.self.kind).toBe('green');
  expect(B.peers[0]?.id).toBe(A.id);
  expect(B.world.homes.map((home) => home.name)).toEqual(['덱코', '민트']);
  expect(B.world.title).toBe(A.world.title);
  expect(B.map).toEqual(recipe);
  expect((await a.action('empty-name', 'rename', { name: ' ' })).ok).toBe(false);
  expect((await a.action('rename', 'rename', { name: ' 덱코잎 ' })).self.name).toBe('덱코잎');
  expect(
    (await b.get<{ id: string; name: string }>('presence', (p) => p.id === A.id && p.name === '덱코잎')).name,
  ).toBe('덱코잎');

  // Another room code is another isolated space.
  const outside = connect(otherCode, '다른 마을', null, undefined, true);
  const O: Welcome = await outside.get('welcome');
  expect(O.slot).toBe(0);
  expect(O.peers).toEqual([]);
  const outsideRecipe = mapRecipeSchema.parse(O.map);
  expect(outsideRecipe).not.toEqual(recipe);

  // Two players plant the same plot at once: exactly one wins and both converge on one revision.
  a.move(481, 603);
  b.move(500, 601);
  const race = await Promise.all([a.action('p1', 'plant', { index: 3 }), b.action('p2', 'plant', { index: 3 })]);
  expect(race.filter((x) => x.ok).length).toBe(1);
  const garden = await Promise.any([
    a.get<{ world: { plots: number[]; rev: number } }>('world', (m) => m.world.plots[3]! > 0),
    b.get<{ world: { plots: number[]; rev: number } }>('world', (m) => m.world.plots[3]! > 0),
  ]);
  expect(garden.world.plots[3]).toBeGreaterThan(0);
  a.send({ type: 'sync' });
  b.send({ type: 'sync' });
  const settled = await Promise.all([
    a.get<{ world: { plots: number[]; rev: number } }>('state', (m) => m.world.rev >= garden.world.rev),
    b.get<{ world: { plots: number[]; rev: number } }>('state', (m) => m.world.rev >= garden.world.rev),
  ]);
  // `serverNow` differs per message; the revision and plots must be identical.
  const same = (w: { rev: number; plots: number[] }) => ({ rev: w.rev, plots: w.plots });
  expect(same(settled[1]!.world)).toEqual(same(settled[0]!.world));
  expect(settled[0]!.world.plots[3]).toBe(garden.world.plots[3]);
  expect((await b.get<{ action: string; index: number }>('effect', (m) => m.action === 'plant')).index).toBe(3);

  // Free landscaping uses the same room authority, and races cannot undo edits.
  const trail = [528, 572, 616, 660]
    .map((x) => cellAt({ x, y: 486 }))
    .find((i) => layout.landAction(A.world.ground, 'path', i, Date.now())?.op === 'lay')!;
  expect(trail).toBeDefined();
  expect((await b.action('too-far', 'tend', { op: 'lay', index: trail })).ok).toBe(false);
  const pavingSpot = cellCenter(trail);
  a.move(pavingSpot.x - 10, pavingSpot.y);
  b.move(pavingSpot.x + 10, pavingSpot.y);
  const paving = await Promise.all([
    a.action('lay-a', 'tend', { op: 'lay', index: trail }),
    b.action('lay-b', 'tend', { op: 'lay', index: trail }),
  ]);
  expect(paving.filter((r) => r.ok)).toHaveLength(1);
  const kindAtTrail = (w: GroundState) => layout.groundKind(w, trail, Date.now());
  for (const c of [a, b]) {
    c.send({ type: 'sync' });
    const s = await c.get<{ world: { ground: GroundState } }>('state', (m) => kindAtTrail(m.world.ground) === 'path');
    expect(kindAtTrail(s.world.ground)).toBe('path');
  }
  const tree = layout.WILD_TREES.keys().next().value!;
  const treeSpot = cellCenter(tree);
  b.move(treeSpot.x, treeSpot.y + 16);
  expect((await b.action('pick-tree', 'tend', { op: 'fruit', index: tree })).ok).toBe(true);
  expect((await b.action('same-tree', 'tend', { op: 'fruit', index: tree })).ok).toBe(false);
  expect(O.world.ground.cells[trail]).toBeUndefined();

  // Cast into the generated pond, not the original island's water.
  const bank = terrain.places.pond!;
  a.move(bank.x, bank.y);
  expect((await a.action('cast-dry', 'cast', { x: bank.x, y: bank.y })).ok).toBe(false);
  const water = { x: terrain.pond.x, y: terrain.pond.y + terrain.pond.ry - 12 };
  const cast = await a.action('cast-pond', 'cast', water);
  expect(cast.ok).toBe(true);
  await wait(Math.max(0, cast.self.fishing!.biteAt - Date.now() + 45));
  const caught = await a.action('reel-south', 'reel');
  const species = cast.self.fishing!.species;
  expect(FISH[species].water).toBe('pond');
  expect(caught.self.fish).toBe(1);
  expect(caught.self.catches[species]).toBe(1);
  expect((await a.action('reel-south', 'reel')).self.catches[species]).toBe(1);
  expect((await a.action('reel-again', 'reel')).ok).toBe(false);
  b.send({ type: 'sync' });
  expect((await b.get<{ self: Welcome['self'] }>('state')).self.fish).toBe(0);

  // A bench costs only the placer an item, including on newly opened northern ground.
  const north = terrain.places.north!;
  const benchCell = [-44, 44, -88, 88]
    .flatMap((dx) => [-36, 0, 36].map((dy) => cellAt({ x: north.x + dx, y: north.y + dy })))
    .find((i) => {
      const p = cellCenter(i);
      return (
        walking.clear(north.x, north.y) &&
        Math.hypot(p.x - north.x, p.y - north.y) >= 29 &&
        Math.hypot(p.x - north.x, p.y - north.y) <= 70 &&
        layout.landAction(A.world.ground, 'bench', i, Date.now())?.op === 'place-bench'
      );
    })!;
  expect(benchCell).toBeDefined();
  a.move(north.x, north.y);
  const placedBench = await a.action('place-in-north', 'tend', { op: 'place-bench', index: benchCell });
  expect(placedBench.ok).toBe(true);
  expect(placedBench.self.pocket.benches).toBe(A.self.pocket.benches - 1);

  const coast = { x: -1584, y: 918 };
  const lanternCell = cellAt(coast);
  const lantern = { op: 'place-lantern', index: lanternCell };
  expect((await a.action('distant-lantern', 'tend', lantern)).ok).toBe(false);
  a.move(coast.x + 38, coast.y);
  b.move(coast.x, coast.y);
  await a.get<{ id: string; x: number; y: number }>(
    'presence',
    (p) => p.id === B.id && p.x === coast.x && p.y === coast.y,
  );
  expect((await a.action('occupied-lantern', 'tend', lantern)).ok).toBe(false);
  b.move(coast.x, coast.y + 37);
  await a.get<{ id: string; x: number; y: number }>(
    'presence',
    (p) => p.id === B.id && p.x === coast.x && p.y === coast.y + 37,
  );
  const placed = await a.action('coast-lantern', 'tend', lantern);
  expect(placed.ok).toBe(true);
  expect(placed.self.pocket.lanterns).toBe(A.self.pocket.lanterns - 1);
  const visible = await b.get<{ world: Welcome['world'] }>(
    'world',
    (m) => m.world.ground.objects[lanternCell]?.kind === 'lantern',
  );
  expect(visible.world.ground.objects[lanternCell]!.kind).toBe('lantern');
  const duplicate = await b.action('duplicate-lantern', 'tend', lantern);
  expect(duplicate.ok).toBe(false);
  expect(duplicate.self.pocket.lanterns).toBe(B.self.pocket.lanterns);
  expect(O.world.ground.objects[lanternCell]).toBeUndefined();

  const nearMailbox = { x: coast.x + 38, y: coast.y };
  const mailboxCell = [cellAt({ x: coast.x + 44, y: coast.y + 36 }), cellAt({ x: coast.x + 88, y: coast.y })].find(
    (i) => layout.landAction(visible.world.ground, 'mailbox', i, Date.now())?.op === 'place-mailbox',
  )!;
  expect(mailboxCell).toBeDefined();
  expect(A.self.pocket.mailboxes).toBe(1);
  expect(A.world.ground.objects[mailboxCell]).toBeUndefined();
  a.move(nearMailbox.x, nearMailbox.y);
  expect((await a.action('mailbox-path', 'tend', { op: 'lay', index: mailboxCell })).ok).toBe(true);
  const postbox = await a.action('mailbox-place', 'tend', { op: 'place-mailbox', index: mailboxCell });
  expect(postbox.ok).toBe(true);
  expect(postbox.self.pocket.mailboxes).toBe(0);
  const postboxVisible = await b.get<{ world: Welcome['world'] }>(
    'world',
    (m) => m.world.ground.objects[mailboxCell]?.kind === 'mailbox',
  );
  expect(layout.groundKind(postboxVisible.world.ground, mailboxCell, Date.now())).toBe('path');

  // Styling is public and shows up on the home exterior.
  expect(
    (
      await a.action('custom', 'style', {
        kind: 'blue',
        color: '#ab4059',
        accessory: 'leaf',
        roof: 'mint',
        decor: 'lamp',
      })
    ).ok,
  ).toBe(true);
  const painted = await b.get<{ world: { homes: { roof: string; decor: string }[] } }>(
    'world',
    (m) => m.world.homes[0]!.roof === 'mint',
  );
  expect(painted.world.homes[0]!.decor).toBe('lamp');

  a.send({ type: 'chat', text: '같은 마을에서 안녕 🌱', sentAt: 1 });
  const chat = await b.get<{ text: string; id: string; name: string; sentAt: number }>('chat');
  expect(chat.name).toBe('덱코잎');
  expect(chat.sentAt).toBeGreaterThan(1);
  expect(chat.text).toBe('같은 마을에서 안녕 🌱');
  expect(chat.id).toBe(A.id);
  expect(outside.inbox.some((x) => ['chat', 'world', 'presence', 'effect'].includes(x.type as string))).toBe(false);

  // Change the wallet through a real purchase before testing restart persistence.
  a.move(1364, 383);
  const purchase = await a.action('wallet-buy-seeds', 'buy', { op: 'seeds' });
  expect(purchase).toMatchObject({
    ok: true,
    self: { coins: A.self.coins - 4, pocket: { seeds: A.self.pocket.seeds + 3 } },
  });

  // The house hides interior coordinates from everyone else.
  a.move(448, 435);
  const work = await a.action('home', 'home-enter');
  expect(work.ok).toBe(true);
  const busy = await b.get<{ id: string; busy: boolean }>('presence', (m) => m.id === A.id && m.busy);
  expect(Object.hasOwn(busy, 'x')).toBe(false);
  expect(Object.hasOwn(busy, 'y')).toBe(false);

  const c = connect(code, '관찰', null);
  const C: Welcome = await c.get('welcome');
  const snap = C.peers.find((x) => x.id === A.id)!;
  expect(snap.busy).toBe(true);
  expect(Object.hasOwn(snap, 'x')).toBe(false);
  expect(C.peers.some((x) => Object.hasOwn(x, 'hash') || Object.hasOwn(x, 'token'))).toBe(false);
  a.send({ type: 'move', x: 123, y: 456, busy: false });
  expect((await a.action('blocked', 'wave')).ok).toBe(false);
  expect((await a.action('busy-land', 'tend', { op: 'lift', index: trail })).ok).toBe(false);

  // Fields the schema does not know are ignored, not fatal.
  a.send({ type: 'move', x: 123, y: 456, busy: false, extra: 1 });
  a.send({ type: 'action', id: 'bad', action: 'wave', index: '3' });
  expect((await a.get<{ id: string; ok: boolean }>('result', (m) => m.id === 'bad')).ok).toBe(false);

  // Compare a real pre-restart state with the next welcome. The separate
  // alarm fixture waits a real minute and verifies credit posting/persistence.
  a.send({ type: 'sync' });
  const beforeRestart = await a.get<{ self: Welcome['self'] }>('state', (m) => m.self.autoWorking === true);
  expect(beforeRestart.self.coins).toBe(purchase.self.coins);
  if (!supplied) {
    await stop();
    await start(); // everything below must survive a process restart
  } else {
    const departing = closed(a.ws);
    a.ws.close();
    await departing;
    await b.get('leave', (m) => m.id === A.id);
  }

  // The browser's token restores the same house, style, coins, chat and plots.
  const again = connect(code, '덱코', A.token);
  const R: Welcome = await again.get('welcome');
  expect(R.slot).toBe(A.slot);
  expect(R.token).toBe(A.token);
  expect(R.map).toEqual(recipe);
  expect(R.self.name).toBe('덱코잎'); // The old local token rejoins without restoring the old display name.
  expect(R.self.kind).toBe('blue');
  expect(R.self.color).toBe('#ab4059');
  expect(R.self.fish).toBe(1);
  expect(R.self.pocket.benches).toBe(A.self.pocket.benches - 1);
  expect(R.world.ground.objects[benchCell]?.kind).toBe('bench');
  expect(R.world.ground.objects[lanternCell]?.kind).toBe('lantern');
  expect(R.self.pocket.lanterns).toBe(A.self.pocket.lanterns - 1);
  expect(R.world.ground.objects[mailboxCell]?.kind).toBe('mailbox');
  expect(R.self.pocket.mailboxes).toBe(0);
  expect(R.self.coins).toBe(beforeRestart.self.coins);
  expect(R.self.pocket.seeds).toBe(beforeRestart.self.pocket.seeds);
  expect(R.self.autoWorking).toBeUndefined();
  expect(R.world.plots[3]).toBe(garden.world.plots[3]);
  expect(kindAtTrail(R.world.ground)).toBe('path');
  expect(R.world.ground.objects[tree]?.picked).toBeGreaterThan(0);
  expect(R.world.title).toBe('봄 강변');
  expect(R.world.homes[0]!.roof).toBe('mint');
  expect(R.messages[0]?.text).toBe(chat.text);
  expect(R.messages[0]?.sentAt).toBe(chat.sentAt);

  again.move(nearMailbox.x, nearMailbox.y);
  const pickedUp = await again.action('mailbox-pickup', 'tend', { op: 'lift-mailbox', index: mailboxCell });
  expect(pickedUp.ok).toBe(true);
  expect(pickedUp.self.pocket.mailboxes).toBe(1);
  again.send({ type: 'sync' });
  const afterPickup = await again.get<{ world: Welcome['world'] }>(
    'state',
    (m) => !m.world.ground.objects[mailboxCell],
  );
  expect(layout.groundKind(afterPickup.world.ground, mailboxCell, Date.now())).toBe('path');
  expect((await again.action('custom', 'style', { roof: 'red' })).ok).toBe(true); // replay of the earlier success
  again.send({ type: 'sync' });
  expect((await again.get<{ self: { roof: string } }>('state')).self.roof).toBe('mint');

  if (!supplied) {
    const mate = connect(code, '민트', B.token);
    await mate.get('welcome');
    again.move(481, 603);
    mate.move(500, 601);
    await wait(Math.max(0, garden.world.plots[3]! + GROW_MS + 20 - Date.now()));
    const harvesting = await Promise.all([
      again.action('harvest-a', 'harvest', { index: 3 }),
      mate.action('harvest-b', 'harvest', { index: 3 }),
    ]);
    expect(harvesting.filter((x) => x.ok).length).toBe(1);
    const winner = harvesting[0]!.ok ? again : mate;
    expect((await winner.action(harvesting[0]!.ok ? 'harvest-a' : 'harvest-b', 'harvest', { index: 3 })).ok).toBe(true);
    winner.send({ type: 'sync' });
    expect(
      (await winner.get<{ world: { plots: number[] } }>('state', (x) => x.world.plots[3] === 0)).world.plots[3],
    ).toBe(0);

    // A new observer sees the settled harvest without another process restart,
    // which the pre-restart wallet and ground snapshots already cover.
    const observer = connect(code, '산책객', null);
    const F: Welcome = await observer.get('welcome');
    expect(F.world.plots[3]).toBe(0);
    expect(kindAtTrail(F.world.ground)).toBe('path');
    expect(F.world.homes[0]!.roof).toBe('mint');
  }

  const left = connect(otherCode, '다른 마을', O.token);
  if (supplied) {
    left.ws.close(); // O stays open in this mode
  } else {
    const other: Welcome = await left.get('welcome');
    expect(other.world.plots.every((x) => x === 0)).toBe(true);
    expect(other.world.ground).toEqual({ cells: {}, objects: {} });
  }
}, 240_000);

test('six residents keep their homes after disconnecting, and a seventh cannot join', async () => {
  const room = randomUUID().replaceAll('-', '');
  const founder = connect(room, '첫 주민', null, undefined, true, '서쪽 마을');
  const initial: Welcome = await founder.get('welcome');
  expect(initial.world.homes.map((h) => h.slot)).toEqual([0]);
  // Wait on a future lot before construction. The vacant lot is not an invisible obstacle.
  const door = HOME_SPOTS[MAX_PLAYERS - 1]!;
  const lot = { x: door.x - 32, y: door.y - 38 };
  founder.move(lot.x, lot.y);
  founder.send({ type: 'sync' });
  await founder.get('state');
  for (let i = 1; i < MAX_PLAYERS; i++) {
    const resident = connect(room, `주민 ${i + 1}`, null);
    const welcome: Welcome = await resident.get('welcome');
    expect(welcome.slot).toBe(i);
    expect(welcome.world.title).toBe('서쪽 마을');
    expect(welcome.world.homes.map((h) => h.slot)).toEqual(Array.from({ length: i + 1 }, (_, index) => index));
    expect(welcome.peers).toHaveLength(1); // Prior residents remain listed but are not simulated online.
    expect(welcome.peers[0]!.y).toBe(lot.y);
    if (i === MAX_PLAYERS - 1) {
      const moved = await resident.get<{ id: string; x: number; y: number }>('presence', (m) => m.id === initial.id);
      expect(moved.y).not.toBe(lot.y);
      expect((await resident.action('focus-six', 'focus-start')).ok).toBe(true);
    }
    resident.ws.close();
    await founder.get('leave', (m) => m.id === welcome.id);
  }
  const full = connect(room, '일곱째', null);
  expect((await full.get<{ message: string }>('error')).message).toContain('주민 6명');
  const invalid = connect(room, '잘못된 재접속', randomUUID());
  expect((await invalid.get<{ message: string }>('error')).message).toContain('저장된 주민 정보');
  founder.ws.close();
  await closed(founder.ws);
  const returned = connect(room, '첫 주민', initial.token);
  const snapshot: Welcome = await returned.get('welcome');
  expect(snapshot.world.homes).toHaveLength(MAX_PLAYERS);
  expect(snapshot.peers).toHaveLength(0);
  expect(snapshot.slot).toBe(0);
}, 20_000);

test('idle presence and automatic work are live-only; entering requires the player’s own door', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const a = connect(room, '나무', null, undefined, true);
  const A: Welcome = await a.get('welcome');
  const b = connect(room, '잎', null);
  await b.get('welcome');

  a.send({ type: 'move', x: 600, y: 451, sleeping: true });
  await b.get('presence', (m) => m.id === A.id && m.sleeping === true && m.x === 600);
  a.move(600, 451);
  await b.get('presence', (m) => m.id === A.id && m.sleeping === undefined && m.x === 600);
  // Riding is only shown for a resident who owns a cart; a fresh resident's claim is dropped.
  a.send({ type: 'move', x: 604, y: 451, riding: true });
  const onFoot = await b.get('presence', (m) => m.id === A.id && m.x === 604);
  expect(Object.hasOwn(onFoot, 'riding')).toBe(false);
  // The same goes for a chameleon on the head.
  a.send({ type: 'move', x: 606, y: 451, pet: true });
  const bareHead = await b.get('presence', (m) => m.id === A.id && m.x === 606);
  expect(Object.hasOwn(bareHead, 'pet')).toBe(false);
  // A spot on the acorn tree is dropped until the server lets the climb start by the squirrel.
  a.send({ type: 'move', x: 608, y: 451, climb: { x: 3, y: 2 } });
  const ground = await b.get('presence', (m) => m.id === A.id && m.x === 608);
  expect(Object.hasOwn(ground, 'climb')).toBe(false);
  expect((await a.action('far-climb', 'climb-start')).ok).toBe(false);
  const foot = { x: CLIMB_NPC.x, y: CLIMB_NPC.y + 14 };
  a.move(foot.x, foot.y);
  await b.get('presence', (m) => m.id === A.id && m.x === foot.x);
  expect((await a.action('climb', 'climb-start')).ok).toBe(true);
  a.send({ type: 'move', ...foot, climb: { x: 2.5, y: 1.6 } });
  const up = await b.get<{ id: string; climb?: { x: number; y: number } }>(
    'presence',
    (m) => m.id === A.id && m.climb?.y === 1.6,
  );
  expect(up.climb).toEqual({ x: 2.5, y: 1.6 });
  // Leaving early pays nothing and brings the Decko back to the path for everyone.
  const early = await a.action('early', 'climb-finish');
  expect(early.ok).toBe(false);
  expect(early.self.coins).toBe(A.self.coins);
  const down = await b.get('presence', (m) => m.id === A.id && !m.climb && m.x === foot.x);
  expect(Object.hasOwn(down, 'climb')).toBe(false);
  expect((await a.action('far', 'auto-work-start')).ok).toBe(false);
  a.move(448, 435);
  const entered = await a.action('work', 'auto-work-start');
  expect(entered.ok).toBe(true);
  expect(entered.self).toMatchObject({ autoWorking: true, coins: A.self.coins, focusStarted: 0 });
  const busy = await b.get('presence', (m) => m.id === A.id && m.autoWorking === true);
  expect(busy.busy).toBe(true);
  expect(Object.hasOwn(busy, 'x')).toBe(false);
  expect(Object.hasOwn(busy, 'y')).toBe(false);

  const observer = connect(room, '산책객', null);
  const C: Welcome = await observer.get('welcome');
  expect(C.peers.find((p) => p.id === A.id)).toMatchObject({ busy: true, autoWorking: true });
  expect(C.peers.find((p) => p.id === A.id)?.x).toBeUndefined();
  a.move(500, 480);
  expect((await a.action('blocked', 'wave')).ok).toBe(false);
  expect(b.inbox.some((m) => m.id === A.id && m.x === 500)).toBe(false);
  a.ws.close();
  await b.get('leave', (m) => m.id === A.id);
  const R: Welcome = await connect(room, '나무', A.token).get('welcome');
  expect(R.self.autoWorking).toBeUndefined();
  expect(R.self.coins).toBe(A.self.coins);
}, 30_000);

test('a connected resident earns a coin a minute and grows from walking, without being ejected', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const player = connect(room, '일하는 주민', null, undefined, true);
  const a: Welcome = await player.get('welcome');
  expect((await player.action('home-start', 'home-enter')).self).toMatchObject({
    coins: a.self.coins,
    autoWorking: true,
  });
  // No sync requests: the real Durable Object alarm must settle and notify by itself.
  const paid = await player.get<{ self: Welcome['self'] }>('state', (m) => m.self.coins > a.self.coins, 125_000);
  expect(paid.self).toMatchObject({ coins: a.self.coins + 1, autoWorking: true, focusStarted: 0 });
  expect((await player.action('walk', 'walk-start')).ok).toBe(true);
  // Under a minute away earns nothing, but the walk is closed.
  expect(await player.action('walked', 'walk-end')).toMatchObject({ ok: true, self: { xp: 0 } });
  const departed = closed(player.ws);
  player.ws.close();
  await departed;
  if (!supplied) {
    await stop();
    await start();
  }
  const resident = connect(room, '일하는 주민', a.token);
  const rejoined: Welcome = await resident.get('welcome');
  expect(rejoined.self).toMatchObject({ coins: paid.self.coins, focusStarted: 0, xp: 0 });
  expect(rejoined.self.autoWorking).toBeUndefined();
  resident.ws.close();
}, 140_000);

afterAll(async () => {
  await stop();
  // workerd can still be releasing SQLite handles just after Wrangler exits on Windows.
  await rm(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
});

test('house mail is private, idempotent, and survives an offline recipient and restart', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const sender = connect(room, '편지 쓰는 덱코', null, undefined, true);
  const a = await sender.get<Welcome>('welcome');
  const receiver = connect(room, '받는 덱코', null);
  const b = await receiver.get<Welcome>('welcome');
  const observer = connect(room, '지나가는 덱코', null);
  await observer.get<Welcome>('welcome');
  const box = (s: number) => houseMailbox(villageMap.homes[s]!.door);
  const text = '내일 다리 앞에서 만나!';
  const delivery = { type: 'mail-send', id: 'letter-1', slot: b.slot, text };
  const result = (client: ReturnType<typeof connect>, id: string) =>
    client.get<{ id: string; ok: boolean }>('mail-result', (m) => m.id === id);

  const left = closed(receiver.ws);
  receiver.ws.close();
  await left;
  await sender.get('leave', (m) => m.id === b.id);
  sender.move(box(a.slot).x, box(a.slot).y);
  sender.send({ ...delivery, id: 'too-far' });
  expect((await result(sender, 'too-far')).ok).toBe(false);
  sender.move(box(b.slot).x, box(b.slot).y);
  sender.send(delivery);
  expect((await result(sender, delivery.id)).ok).toBe(true);
  sender.send(delivery);
  expect((await result(sender, delivery.id)).ok).toBe(true);
  observer.move(box(b.slot).x, box(b.slot).y);
  observer.send({ type: 'mail-open', id: 'wrong-box', slot: b.slot });
  expect((await result(observer, 'wrong-box')).ok).toBe(false);
  expect(JSON.stringify(observer.inbox)).not.toContain(text);
  expect(JSON.stringify(sender.inbox)).not.toContain(text);
  const coast = { x: -1584, y: 918 };
  const dropbox = cellAt(coast);
  const secondText = '공용 우체통에서도 안녕!';
  const publicDelivery = {
    type: 'mail-send',
    id: 'letter-from-coast',
    slot: b.slot,
    text: secondText,
    dropbox,
    gift: 'seeds',
  };
  sender.move(coast.x + 39, coast.y);
  sender.send({ ...publicDelivery, id: 'no-box-here' });
  expect((await result(sender, 'no-box-here')).ok).toBe(false);
  expect((await sender.action('public-postbox', 'tend', { op: 'place-mailbox', index: dropbox })).ok).toBe(true);
  await wait(1850);
  sender.send({ ...publicDelivery, id: 'no-stock', gift: 'wood' });
  expect((await result(sender, 'no-stock')).ok).toBe(false);
  sender.send({ ...publicDelivery, id: 'ambiguous', fromHouse: a.slot });
  expect((await result(sender, 'ambiguous')).ok).toBe(false);
  sender.send(publicDelivery);
  expect((await result(sender, publicDelivery.id)).ok).toBe(true);
  await sender.get<Welcome>('state', (m) => m.self.pocket.seeds === a.self.pocket.seeds - 1);
  sender.send(publicDelivery);
  expect((await result(sender, publicDelivery.id)).ok).toBe(true);
  sender.send({ ...publicDelivery, gift: 'bench' });
  expect((await result(sender, publicDelivery.id)).ok).toBe(false);
  expect(JSON.stringify(observer.inbox)).not.toContain(secondText);
  expect(JSON.stringify(observer.inbox)).not.toContain('letter-from-coast');
  if (!supplied) {
    await stop();
    await start();
  }
  const restored = connect(room, '받는 덱코', b.token);
  const received = await restored.get<Welcome>('welcome');
  expect(received.self.pocket.seeds).toBe(b.self.pocket.seeds + 1);
  expect(JSON.stringify(received)).not.toContain(secondText);
  expect((await restored.get<{ count: number }>('mail-unread')).count).toBe(2);
  restored.move(box(b.slot).x, box(b.slot).y);
  restored.send({ type: 'mail-open', id: 'read-mine' });
  const inbox = await restored.get<{ id: string; letters: Letter[] }>('mail-inbox', (m) => m.id === 'read-mine');
  expect(inbox.letters).toHaveLength(2);
  expect(inbox.letters[0]).toMatchObject({ sender: '편지 쓰는 덱코', text: secondText, gift: 'seeds', unread: true });
  expect(inbox.letters[1]).toMatchObject({ sender: '편지 쓰는 덱코', text, unread: true });
  expect((await restored.get<{ count: number }>('mail-unread')).count).toBe(0);
  restored.send({ type: 'mail-open', id: 'read-again' });
  const reread = await restored.get<{ id: string; letters: Letter[] }>('mail-inbox', (m) => m.id === 'read-again');
  expect(reread.letters[0]?.unread).toBe(false);
  // A recipient can send just a gift from their own box, without sharing the inbox.
  const giftOnly = { type: 'mail-send', id: 'return-seeds', slot: a.slot, fromHouse: b.slot, gift: 'seeds', text: '' };
  restored.send({ ...giftOnly, id: 'wrong-origin', fromHouse: a.slot });
  expect((await result(restored, 'wrong-origin')).ok).toBe(false);
  restored.send(giftOnly);
  expect((await result(restored, giftOnly.id)).ok).toBe(true);
  const state = await restored.get<Welcome>('state');
  expect(state.self.pocket.seeds).toBe(b.self.pocket.seeds);
  // Wrangler restarts and the postbox wait alone can exceed Bun's 5s default on CI runners.
}, 60_000);

test.skipIf(!!supplied)(
  'same-storage rollout upgrades old rooms and preserves saved furniture and inventory',
  async () => {
    await start();
    const room = randomUUID().replaceAll('-', '');
    const founder = connect(room, '기존 주민', null, undefined, true, '기존 마을');
    const before = await founder.get<Welcome>('welcome');
    expect(before.map?.version).toBe(1);
    const ground = before.world.ground;
    const { garden } = loadLayout(before.map);
    const candidates = [
      { x: 528, y: 486 },
      { x: 572, y: 486 },
      { x: 616, y: 486 },
      { x: 528, y: 522 },
    ];
    const patch = candidates.find(
      (point) => garden.landAction(ground, 'bench', cellAt(point), Date.now())?.op === 'place-bench',
    )!;
    expect(patch).toBeDefined();
    const index = cellAt(patch);
    founder.move(patch.x, patch.y + 34);
    expect((await founder.action('put-bench-before-release', 'tend', { op: 'place-bench', index })).ok).toBe(true);
    await stop();
    await start(false);
    const restored = await connect(room, '기존 주민', before.token).get<Welcome>('welcome');
    expect(restored.map).toMatchObject({ version: 2, source: 'v1', seed: before.map!.seed });
    expect(restored.world.ground.objects[index]?.kind).toBe('bench');
    expect(restored.world.homes).toEqual(before.world.homes);
    expect(restored.self.coins).toBe(before.self.coins);
    expect(restored.self.pocket).toEqual({
      ...before.self.pocket,
      benches: before.self.pocket.benches - 1,
      hoes: 1,
      rods: 1,
      pathKits: 1,
    });
    const guest = await connect(room, '새 주민', null).get<Welcome>('welcome');
    expect(guest.self.pocket).toMatchObject({ mats: 0, benches: 0, hoes: 0 });
    expect(guest.map).toEqual(restored.map);
    const created = await connect(randomUUID().replaceAll('-', ''), '새 섬 주민', null, undefined, true).get<Welcome>(
      'welcome',
    );
    expect(created.map).toMatchObject({ version: 6 });
    expect(created.self.pocket).toMatchObject({ seeds: 12, benches: 0, rods: 0 });
  },
  60_000,
);

async function cookieFor(id: string): Promise<string> {
  const jwt = await new SignJWT({ sub: id })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('deckoland')
    .setAudience('session')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(sessionKey));
  return `deckoland-session=${jwt}`;
}

test.skipIf(!!supplied)(
  'Decko Party creates a session only after same-origin single-use email verification',
  async () => {
    await start();
    const local = origin.replace('127.0.0.1', 'localhost');
    const post = (action: string, data: unknown, headers: Record<string, string> = {}) =>
      fetch(`${local}/auth/email/${action}`, {
        method: 'POST',
        headers: { Origin: local, 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(data),
      });
    const state = (Cookie: string) =>
      fetch(`${local}/api/account`, { headers: { Cookie } }).then((r) => r.json() as Promise<AccountState>);
    const cookie = (r: Response, name: string) =>
      r.headers
        .getSetCookie()
        .find((v) => v.startsWith(`deckoland-${name}=`))!
        .split(';')[0]!;
    const email = `${randomUUID()}@example.org`;
    expect((await post('request', { email }, { Origin: 'https://decko.party' })).status).toBe(403);
    expect((await post('request', { email: 'not an address' })).status).toBe(400);
    expect((await post('request', { email, extra: 'a'.repeat(2000) })).status).toBe(400);
    const sent = await post('request', { email: ` ${email.toUpperCase()} ` });
    expect(sent.status).toBe(204);
    expect(sent.headers.get('cache-control')).toContain('no-store');
    expect(sent.headers.get('set-cookie')).toContain('HttpOnly');
    const challenge = cookie(sent, 'challenge');
    expect((await state(challenge)).signedIn).toBe(false);
    const throttle = await post('request', { email });
    expect(throttle.status).toBe(429);
    const code = await deliveredCode(email);
    expect(log.join('')).toContain('login@decko.party');
    expect((await post('verify', { code })).status).toBe(400);
    expect((await post('verify', { code }, { Cookie: challenge, Origin: 'https://decko.party' })).status).toBe(403);
    const verify = () => post('verify', { code }, { Cookie: challenge });
    const race = await Promise.all([verify(), verify()]);
    expect(race.map((r) => r.status).sort()).toEqual([204, 401]);
    const Cookie = cookie(race.find((r) => r.ok)!, 'session');
    const account = await state(Cookie);
    expect(account).toMatchObject({ signedIn: true, provider: 'decko', worlds: [], solo: [] });
    expect(JSON.stringify(account)).not.toContain(email);
    expect((await verify()).status).toBe(401);
    await fetch(`${local}/auth/logout`, { method: 'POST', headers: { Origin: local, Cookie } });
    expect((await state(Cookie)).signedIn).toBe(false);

    const other = `${randomUUID()}@example.org`;
    const next = cookie(await post('request', { email: other }), 'challenge');
    const valid = await deliveredCode(other);
    const wrong = valid === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await post('verify', { code: wrong }, { Cookie: next })).status).toBe(401);
    expect((await post('verify', { code: valid }, { Cookie: next })).status).toBe(401);
  },
  30000,
);

test.skipIf(!!supplied)(
  'account solo writes are private, scoped, bounded and revision checked',
  async () => {
    await start();
    const id = randomUUID().replaceAll('-', '');
    const credentials = async (key: string) => {
      const Cookie = await cookieFor(key.repeat(64));
      const account = await fetch(`${origin}/api/account`, { headers: { Cookie } });
      const { scope } = (await account.json()) as AccountState;
      return { Origin: origin, 'Content-Type': 'application/json', Cookie, 'x-deckoland-scope': scope! };
    };
    const first = await credentials('d');
    const other = await credentials('e');
    const send = (payload: unknown, headers = first) =>
      fetch(`${origin}/api/account/solo`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
    const data = {
      name: '해솔',
      kind: 'yellow',
      color: '',
      accessory: 'leaf',
      roof: 'mint',
      decor: 'lamp',
      homeStyle: 'shed',
      coins: 55,
      harvest: 7,
      fruit: 3,
      fish: 9,
      xp: 207,
      hunger: 74,
      affection: 53,
      growthAt: 5,
      potted: false,
      bought: true,
      catches: { tuna: 4 },
      map: { version: 5, seed: id },
      ground: { cells: { '65': 75 }, objects: {} },
      pocket: starterPocket(),
    };
    const save = { op: 'save', id, data, revision: 0, title: '가을섬' };
    const read = { op: 'read', id };
    expect((await send(save, { ...first, Cookie: '' })).status).toBe(401);
    expect((await send(save, { ...first, Origin: 'https://decko.party' })).status).toBe(403);
    expect((await send(save, { ...first, Cookie: other.Cookie })).status).toBe(401);
    expect((await send({ ...save, data: { ...data, coins: -1 } })).status).toBe(400);
    expect((await send({ ...save, title: 'a'.repeat(512 * 1024) })).status).toBe(400);
    expect((await send({ ...save, revision: 5 })).status).toBe(409);
    const created = await send({ ...save, data: { ...data, messages: ['기기 전용'], token: '로컬', weather: 'rain' } });
    expect(await created.json()).toEqual({ revision: 1 });
    expect((await send(read, other)).status).toBe(404);
    const row = await send(read);
    expect(row.headers.get('Cache-Control')).toBe('no-store');
    expect(await row.json()).toEqual({ id, title: save.title, data, revision: 1 });
    // A lost reply may retry the identical write. Two distinct successors cannot both win.
    expect(await (await send(save)).json()).toEqual({ revision: 1 });
    const results = await Promise.all(['솔섬', '별섬'].map((title) => send({ ...save, title, revision: 1 })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await (await send(read)).json()).toMatchObject({ revision: 2, title: results[0]!.ok ? '솔섬' : '별섬' });
  },
  20000,
);

test.skipIf(!!supplied)(
  'Google account shares multiple world records and links only a proven existing resident',
  async () => {
    await start();
    const accountCookie = await cookieFor('a'.repeat(64));
    const secondCookie = await cookieFor('b'.repeat(64));
    const account = (cookie?: string) =>
      fetch(`${origin}/api/account`, { headers: cookie ? { Cookie: cookie } : {} }).then(
        (r) => r.json() as Promise<AccountState>,
      );
    const first = randomUUID().replaceAll('-', '');
    const second = randomUUID().replaceAll('-', '');
    const guestRoom = randomUUID().replaceAll('-', '');
    const oauth = await fetch(`${origin}/auth/google?room=${first}&intent=link`, { redirect: 'manual' });
    const redirect = new URL(oauth.headers.get('Location')!);
    expect(redirect.hostname).toBe('accounts.google.com');
    expect(redirect.searchParams.get('scope')).toBe('openid');
    expect(redirect.searchParams.get('code_challenge_method')).toBe('S256');
    expect(oauth.headers.get('Set-Cookie')).toContain('HttpOnly');
    const returned = await fetch(`${origin}/auth/google/callback?code=not-a-real-code&state=wrong`, {
      redirect: 'manual',
      headers: { Cookie: oauth.headers.get('Set-Cookie')!.split(';')[0]! },
    });
    expect(returned.headers.get('Location')).toBe(`${origin}/?login=failed`);
    expect(await account()).toEqual({ available: true, signedIn: false, worlds: [] });
    for (const [room, title] of [
      [first, '첫 번째 정원'],
      [second, '두 번째 정원'],
    ] as const) {
      const founder = connect(room, '주민', null, 'blue', true, title, { cookie: accountCookie, account: true });
      const welcome = await founder.get<Welcome>('welcome');
      expect(welcome.slot).toBe(0);
      expect(welcome.token).toBeNull();
      expect(await founder.get('google-linked')).toMatchObject({ linked: true });
      const close = closed(founder.ws);
      founder.ws.close();
      await close;
    }
    const guest = connect(guestRoom, '기존 주민', null, 'green', true, '기존 정원');
    const old = await guest.get<Welcome>('welcome');
    expect(old.token).toBeTruthy();
    expect((await guest.action('google-fixture-name', 'rename', { name: '저장된 주민' })).ok).toBe(true);
    expect((await guest.action('google-fixture-home', 'style', { roof: 'mint' })).ok).toBe(true);
    guest.move(1364, 383);
    const purchased = await guest.action('google-fixture-buy', 'buy', { op: 'seeds' });
    expect(purchased.ok).toBe(true);
    expect(purchased.self.pocket.seeds).toBeGreaterThan(old.self.pocket.seeds);
    guest.send({ type: 'google-link' });
    await guest.get('google-linked', (message) => typeof message.error === 'string');
    const close = closed(guest.ws);
    guest.ws.close();
    await close;
    await wait(60);
    const authenticatedGuest = connect(guestRoom, '기존 주민', old.token, undefined, false, undefined, {
      cookie: accountCookie,
    });
    await authenticatedGuest.get<Welcome>('welcome');
    const changedScope = (await account(secondCookie)).scope;
    authenticatedGuest.send({ type: 'google-link', scope: changedScope });
    await authenticatedGuest.get('google-linked', (message) => typeof message.error === 'string');
    expect((await account(accountCookie)).worlds.some((world) => world.id === guestRoom)).toBe(false);
    authenticatedGuest.send({ type: 'google-link' });
    await authenticatedGuest.get('google-linked', (message) => message.linked === true);
    const guestClose = closed(authenticatedGuest.ws);
    authenticatedGuest.ws.close();
    await guestClose;
    expect((await account(accountCookie)).worlds.map((entry) => entry.id).sort()).toEqual(
      [first, second, guestRoom].sort(),
    );
    expect((await account(secondCookie)).worlds).toEqual([]);
    const wrong = connect(guestRoom, '기존 주민', null, undefined, false, undefined, {
      cookie: secondCookie,
      account: true,
      resume: true,
    });
    await wrong.get('error');
    const forged = connect(guestRoom, '기존 주민', null, undefined, false, undefined, {
      account: true,
      resume: true,
      extraHeaders: { 'x-deckoland-account': 'a'.repeat(64), 'x-deckoland-account-expiry': String(2 ** 40) },
    });
    await forged.get('error');
    const changed = connect(guestRoom, '다른 탭', null, undefined, false, undefined, {
      cookie: accountCookie,
      initial: { type: 'join', room: guestRoom, name: '다른 탭', account: true, resume: true, scope: changedScope },
    });
    await changed.get('error');
    const resumed = connect(guestRoom, '새 기기', null, undefined, false, undefined, {
      cookie: accountCookie,
      account: true,
      resume: true,
    });
    const sameResident = await resumed.get<Welcome>('welcome');
    expect(sameResident.slot).toBe(old.slot);
    expect(sameResident.self.name).toBe('저장된 주민');
    expect(sameResident.self.kind).toBe(old.self.kind);
    expect(sameResident.self.roof).toBe('mint');
    expect(sameResident.self.pocket).toEqual(purchased.self.pocket);
    expect(sameResident.self.coins).toBe(purchased.self.coins);
    expect(sameResident.map).toEqual(old.map);
    const resumedClose = closed(resumed.ws);
    resumed.ws.close();
    await resumedClose;
    await stop();
    await start();
    const restarted = connect(guestRoom, '다른 새 기기', null, undefined, false, undefined, {
      cookie: accountCookie,
      account: true,
      resume: true,
    });
    const persisted = await restarted.get<Welcome>('welcome');
    expect(persisted.slot).toBe(old.slot);
    expect(persisted.self).toMatchObject({
      name: '저장된 주민',
      roof: 'mint',
      pocket: purchased.self.pocket,
      coins: purchased.self.coins,
    });
    expect((await account(accountCookie)).worlds.some(({ id }) => id === guestRoom)).toBe(true);
  },
);

test.skipIf(!!supplied)('a solo import is all or nothing and keeps a local recovery path with Google', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const cookie = await cookieFor('c'.repeat(64));
  const initial = {
    type: 'import-village',
    room,
    name: '솔이',
    title: '소나무섬',
    homeStyle: 'porch',
    account: true,
    map: { version: 4, seed: 'e9553817880e93a3b5c1113df5d3a0f5' },
    carry: {
      ground: { cells: { 120: -2 }, objects: {} },
      pocket: starterPocket(),
      coins: 100_077,
      harvest: 0,
      fruit: 3,
      fish: 1,
      catches: { carp: 1 },
      bought: false,
      potted: false,
      accessory: 'none',
      roof: 'mint',
      decor: 'none',
      xp: 120,
      affection: 50,
      hunger: 70,
    },
  } satisfies ImportVillageMessage;
  const attempt = (message: object) =>
    connect(room, initial.name, null, undefined, false, undefined, { initial: message, cookie });
  expect(await attempt({ ...initial, carry: { ...initial.carry, coins: -1 } }).get('error')).toMatchObject({
    message: expect.stringContaining('원래 마을은 그대로 있어요'),
  });
  expect(await attempt({ ...initial, type: 'join', create: true }).get('error')).toMatchObject({
    message: expect.stringContaining('업데이트'),
  });
  await closed(attempt({ ...initial, padding: 'x'.repeat(MAX_VILLAGE_IMPORT_BYTES) }).ws);
  await closed(
    attempt({ type: 'join', room, name: initial.name, create: true, padding: 'x'.repeat(MAX_MESSAGE_BYTES) }).ws,
  );
  expect(await connect(room, '방문객', null).get('error')).toMatchObject({
    message: expect.stringContaining('아직 열리지 않은 마을'),
  });

  const founder = attempt(initial);
  const imported = await founder.get<Welcome>('welcome');
  expect(imported.token).toBeTruthy();
  expect(imported.map).toEqual(initial.map);
  expect(imported.self).toMatchObject({
    coins: 100_077,
    roof: 'mint',
    pocket: initial.carry.pocket,
    xp: 120,
    catches: initial.carry.catches,
  });
  expect(imported.world.ground).toEqual(initial.carry.ground);
  expect(imported.world.homes[0]?.homeStyle).toBe('porch');
  expect(await founder.get('google-linked')).toMatchObject({ linked: true });
  expect(await attempt({ ...initial, title: '다른 마을' }).get('error')).toBeDefined();

  await stop();
  await start();
  const reopened = await connect(room, '솔이', imported.token).get<Welcome>('welcome');
  expect(reopened.world.title).toBe(initial.title);
  expect(reopened.world.ground).toEqual(imported.world.ground);
  expect(reopened.world.homes).toEqual(imported.world.homes);
  expect(reopened.self.pocket).toEqual(imported.self.pocket);
});

async function sharedHillside() {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const initial = {
    type: 'import-village',
    room,
    name: '솔이',
    title: '언덕섬',
    account: false,
    map: TERRAIN_PRESETS[0].recipe,
    carry: {
      ground: { cells: {}, objects: {} },
      pocket: starterPocket(true),
      coins: 0,
      harvest: 0,
      fruit: 0,
      fish: 0,
      catches: {},
      bought: false,
      potted: false,
      accessory: 'none',
      roof: 'mint',
      decor: 'none',
      xp: 0,
      affection: 50,
      hunger: 70,
    },
  } satisfies ImportVillageMessage;
  const player = connect(room, initial.name, null, undefined, false, undefined, { initial });
  await player.get('welcome');
  return { room, player };
}

test('a shared turn around the house must clear every leg within one move budget', async () => {
  const { room, player } = await sharedHillside();
  const neighbor = connect(room, '이웃', null);
  await neighbor.get('welcome');
  player.move(504, 438);
  const wall = { x: 498, y: 416.7 };
  player.move(wall.x, wall.y);
  const move = { type: 'move', x: 494.9, y: 432.5 };
  player.send(move);
  expect(await player.get('elevation-position')).toMatchObject(wall);
  // A valid first leg must not commit if the next one cuts the wall.
  player.send({ ...move, via: [{ x: 498, y: 421 }] });
  expect(await player.get('elevation-position')).toMatchObject(wall);
  const corner = { x: 498, y: 429 };
  player.send({ ...move, via: [{ x: 498, y: 280 }, corner] });
  expect(await player.get('elevation-position')).toMatchObject(wall);
  player.send({ ...move, via: [corner] });
  const seen = await neighbor.get('presence', (m) => m.x === move.x && m.y === move.y);
  expect(seen).not.toHaveProperty('via');
});

test('shared hops keep their approach line and cost four each way even with a retry', async () => {
  const { player } = await sharedHillside();
  // Walk around the house, then stop 28px below the curved grass lip.
  player.move(504, 438);
  player.move(491, 205);
  const hop = { type: 'elevation-jump', from: 374, to: 307, sequence: 1 };
  for (let i = 0; i < 2; i++) {
    player.send(hop);
    const reply = await player.get('elevation-jump-result');
    expect(reply).toMatchObject({ ok: true, x: 491, y: 162, sequence: 1 });
    expect(reply.hunger).toBeCloseTo(66, 1);
  }
  player.move(491, 164);
  player.send({ type: 'elevation-jump', from: 307, to: 374, sequence: 2 });
  const drop = await player.get('elevation-jump-result');
  expect(drop).toMatchObject({ ok: true, x: 491, y: 204, sequence: 2 });
  expect(drop.hunger).toBeCloseTo(62, 1);
});

test('gathering tools and stone stock remain private and persist with the shared rock cooldown', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const a = connect(room, '목수', null, undefined, true);
  const initial = await a.get<Welcome>('welcome');
  const b = connect(room, '돌 줍는 덱코', null);
  const guest = await b.get<Welcome>('welcome');
  const { garden } = loadLayout(initial.map);
  const index = [...garden.rockCells][0]!;
  const rock = cellCenter(index);
  a.move(rock.x, rock.y);
  expect((await a.action('no-pickaxe', 'tend', { op: 'chip-rock', index })).ok).toBe(false);
  const shop = villageMap.places.shop!;
  for (const user of [a, b]) {
    user.move(shop.x, shop.y);
    expect((await user.action('buy-pickaxe', 'buy', { op: 'pickaxe' })).ok).toBe(true);
    user.move(rock.x, rock.y);
  }
  expect((await a.action('mine-first', 'tend', { op: 'chip-rock', index })).self.pocket.stone).toBe(2);
  const duplicate = await a.action('mine-first', 'tend', { op: 'chip-rock', index });
  expect(duplicate.self.pocket.stone).toBe(2);
  expect((await b.action('same-rock', 'tend', { op: 'chip-rock', index })).self.pocket.stone).toBe(0);
  const aClose = closed(a.ws);
  a.ws.close();
  await aClose;
  const bClose = closed(b.ws);
  b.ws.close();
  await bClose;
  if (!supplied) {
    await stop();
    await start(false);
  }
  const aAgain = await connect(room, '목수', initial.token).get<Welcome>('welcome');
  const bAgain = await connect(room, '돌 줍는 덱코', guest.token).get<Welcome>('welcome');
  expect(aAgain.self.pocket).toMatchObject({ pickaxes: 1, stone: 2 });
  expect(bAgain.self.pocket).toMatchObject({ pickaxes: 1, stone: 0 });
  expect(aAgain.world.ground.gathered?.[index]).toBeGreaterThan(0);
  expect(aAgain.world.ground.gathered).toEqual(bAgain.world.ground.gathered!);
  expect(aAgain.world.ground.cells[index]).toBeUndefined();
}, 20_000);

test.skipIf(!!supplied)(
  'the authoritative seasonal farm replicates once, rejects harvest replays, and reloads the same crop',
  async () => {
    // The preceding tools test starts a modern island worker; this fixture uses the legacy hoe.
    await stop();
    await start(true);
    const room = randomUUID().replaceAll('-', '');
    const a = connect(room, '농부 덱코', null, undefined, true);
    const A = await a.get<Welcome>('welcome');
    const b = connect(room, '밭 구경', null);
    const B = await b.get<Welcome>('welcome');
    expect(A.self.pocket.farm).toBeUndefined();
    expect(A.world.ground.farm).toBeUndefined();
    const { garden, walking } = loadLayout(A.map);
    const now = Date.now();
    const seed = CROP_IDS.find((id) => CROPS[id].season === islandSeason(now))!;
    const shop = villageMap.places.shop!;
    a.move(shop.x, shop.y);
    const seeded = await a.action('farm-buy-seed', 'buy', { op: `seed:${seed}` });
    expect(seeded.ok).toBe(true);
    expect(seeded.self.pocket.farm?.seeds[seed]).toBe(1);
    expect((await a.action('farm-buy-seed', 'buy', { op: `seed:${seed}` })).self.pocket.farm?.seeds[seed]).toBe(1);
    // Separate wallets keep the fixture affordable even when summer seeds cost five coins.
    b.move(shop.x, shop.y);
    const can = await b.action('farm-buy-can', 'buy', { op: 'watering-can' });
    expect(can.ok).toBe(true);

    const index = [420, 464, 508, 552, 596, 640, 684]
      .flatMap((x) => [574, 610, 646, 682, 718].map((y) => cellAt({ x, y })))
      .find((i) => {
        const { x, y } = cellCenter(i);
        return walking.clear(x, y) && garden.landAction(A.world.ground, 'hoe', i, now)?.op === 'till';
      })!;
    expect(index).toBeDefined();
    const { x, y } = cellCenter(index);
    a.move(x, y);
    expect((await a.action('farm-till', 'tend', { op: 'till', index })).ok).toBe(true);
    const op = { op: 'sow', index, kind: seed };
    const planted = await a.action('farm-sow', 'farm', op);
    expect(planted.ok).toBe(true);
    expect(planted.self.pocket.farm?.seeds).toEqual({});
    const plant = await b.get<{ world: Welcome['world'] }>('world', (m) => !!m.world.ground.farm?.crops[index]);
    expect(plant.world.ground.farm?.crops[index]).toMatchObject({ id: seed, owner: A.slot, growth: 0 });
    expect((await a.action('farm-sow', 'farm', op)).ok).toBe(true);
    expect((await a.action('farm-duplicate', 'farm', op)).ok).toBe(false);
    expect((await a.action('farm-reap-early', 'farm', { op: 'reap', index })).ok).toBe(false);
    b.move(x, y);
    const watered = await b.action('farm-water', 'farm', { op: 'water', index });
    expect(watered.ok).toBe(farmWeather(islandDay(now)) !== 'rain');
    if (watered.ok) {
      expect((await b.action('farm-water', 'farm', { op: 'water', index })).ok).toBe(true);
      expect((await b.action('farm-dry-repeat', 'farm', { op: 'water', index })).ok).toBe(false);
    }

    expect((await b.action('farm-steal-discard', 'farm', { op: 'discard', index })).ok).toBe(false);
    const departed = closed(a.ws);
    a.ws.close();
    await departed;
    await b.get('leave', (m) => m.id === A.id);
    const R = await connect(room, '농부 덱코', A.token).get<Welcome>('welcome');
    expect(R.world.ground.farm?.crops[index]?.id).toBe(seed);
    expect(R.self.pocket.farm?.seeds).toEqual({});
    const helperDeparted = closed(b.ws);
    b.ws.close();
    await helperDeparted;
    const helper = await connect(room, '밭 구경', B.token).get<Welcome>('welcome');
    expect(helper.self.pocket.farm?.can).toBe(true);
    expect(B.self.pocket.farm).toBeUndefined();
  },
  60_000,
);

test('outdoor buys and edits replay once, replicate, and preserve ownership after reconnect', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const host = connect(room, '바구니 주인', null, undefined, true);
  const a = await host.get<Welcome>('welcome');
  const guest = connect(room, '구경 온 주민', null);
  const b = await guest.get<Welcome>('welcome');
  expect(a.self.pocket.outdoor).toBeUndefined();
  expect(a.world.ground.outdoor).toBeUndefined();
  const shop = villageMap.places.shop!;
  host.move(shop.x, shop.y);
  const item = { op: 'outdoor:picnic-basket' };
  const paid = await host.action('basket-buy', 'buy', item);
  expect(paid.ok).toBe(true);
  expect(paid.self.coins).toBe(a.self.coins - 8);
  expect(paid.self.pocket.outdoor).toEqual({ 'picnic-basket': 1 });
  expect((await host.action('basket-buy', 'buy', item)).self.pocket.outdoor).toEqual({ 'picnic-basket': 1 });

  const index = cellAt({ x: -1584, y: 918 });
  const at = cellCenter(index);
  const edit = { op: 'place-outdoor', kind: 'picnic-basket', index, rotation: 3 };
  host.move(at.x + 44, at.y);
  guest.move(at.x + 44, at.y);
  const placed = await host.action('basket-place', 'tend', edit);
  expect(placed.ok).toBe(true);
  expect(placed.self.pocket.outdoor).toEqual({});
  const replica = await guest.get<{ world: Welcome['world'] }>('world', (m) => !!m.world.ground.outdoor?.[index]);
  expect(replica.world.ground.outdoor?.[index]).toEqual({
    id: 'picnic-basket',
    anchor: index,
    rotation: 3,
    ownerId: String(a.slot),
  });
  expect((await host.action('basket-place', 'tend', edit)).ok).toBe(true);
  const lift = { op: 'lift-outdoor', index };
  expect((await guest.action('basket-guest', 'tend', lift)).ok).toBe(false);
  const disconnected = closed(host.ws);
  host.ws.close();
  await disconnected;
  await guest.get('leave', (m) => m.id === a.id);
  const newHost = connect(room, '바구니 주인', a.token);
  const back = await newHost.get<Welcome>('welcome');
  expect(back.slot).toBe(a.slot);
  expect(back.world.ground.outdoor?.[index]?.id).toBe('picnic-basket');
  newHost.move(at.x + 44, at.y);
  expect((await newHost.action('basket-lift', 'tend', lift)).self.pocket.outdoor).toEqual({ 'picnic-basket': 1 });
  expect((await newHost.action('basket-lift', 'tend', lift)).self.pocket.outdoor).toEqual({ 'picnic-basket': 1 });
  expect((await newHost.action('basket-absent', 'tend', lift)).ok).toBe(false);
  expect(b.self.pocket.outdoor).toBeUndefined();
}, 60_000);

test('starter house designs stay attached to individual residents through a SQLite restart', async () => {
  await start();
  const room = randomUUID().replaceAll('-', '');
  const owner = connect(room, '첫 주민', null, undefined, true, '함께 사는 마을', { homeStyle: 'shed' });
  const first = await owner.get<Welcome>('welcome');
  const guest = connect(room, '둘째 주민', null, undefined, false, undefined, { homeStyle: 'porch' });
  const second = await guest.get<Welcome>('welcome');
  expect(second.world.homes.map(({ slot, homeStyle }) => [slot, homeStyle])).toEqual([
    [0, 'shed'],
    [1, 'porch'],
  ]);
  const unselected = connect(room, '새 기본집 주민', null);
  const third = await unselected.get<Welcome>('welcome');
  expect(third.world.homes[2]?.homeStyle).toBe('gable');
  const invalid = connect(room, '처음 온 주민', null, undefined, false, undefined, { homeStyle: 'unknown-roof' });
  const fourth = await invalid.get<Welcome>('welcome');
  expect(fourth.world.homes[3]?.homeStyle).toBe('gable');
  await stop();
  await start();
  const returned = connect(room, '첫 주민', first.token, undefined, false, undefined, {
    resume: true,
    homeStyle: 'split',
  });
  const saved = await returned.get<Welcome>('welcome');
  expect(saved.slot).toBe(first.slot);
  expect(saved.world.homes.map(({ slot, homeStyle }) => [slot, homeStyle])).toEqual([
    [0, 'shed'],
    [1, 'porch'],
    [2, 'gable'],
    [3, 'gable'],
  ]);
  expect(saved.world.homes.every(({ roof }) => roof === 'original')).toBe(true);
}, 45_000);
