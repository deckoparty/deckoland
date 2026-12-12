import { describe, expect, test } from 'bun:test';
import {
  applyAction,
  cleanText,
  closeFocus,
  createProfile,
  emptySpace,
  homeOption,
  presence,
  type Space,
  selfState,
  settleHome,
  type User,
} from '../../src/server/rules';
import { CLIMB_COURSE, CLIMB_MIN_SECONDS, CLIMB_NPC, CLIMB_REWARD, followClimb } from '../../src/shared/climb';
import { FOCUS_MS, GROW_MS } from '../../src/shared/content';
import { castLine, FISH } from '../../src/shared/fishing';
import { cellAt, groundKind } from '../../src/shared/gardening';
import { INCOME_MINUTE_MS } from '../../src/shared/income';
import { ISLAND_DAY_MS, islandDayStart } from '../../src/shared/seasons';
import { ACTION_PLACES, HOME_SPOTS, POT_SPOTS } from '../../src/shared/village';

function playerAt(x: number, y: number, coins = 8): { user: User; space: Space } {
  const profile = createProfile('hash-1', 0, '덱코');
  profile.coins = coins;
  const user: User = { profile, player: { id: 'p1', x, y } };
  return { user, space: { ...emptySpace(), profiles: [profile] } };
}

const act = (user: User, space: Space, action: string, now: number, extra: Record<string, unknown> = {}) =>
  applyAction(user, space, { id: `id-${action}-${now}`, action, ...extra }, now);

describe('village rules', () => {
  test('planting and harvesting need the farm and respect growth time', () => {
    const far = playerAt(0, 0);
    expect(act(far.user, far.space, 'plant', 1000, { index: 3 }).result).toMatchObject({
      ok: false,
      message: '텃밭에 가까이 가야 해요.',
    });

    const { user, space } = playerAt(ACTION_PLACES.farm.x, ACTION_PLACES.farm.y);
    const planted = act(user, space, 'plant', 1000, { index: 3 });
    expect(planted.result.ok).toBe(true);
    expect(planted).toMatchObject({ publicChanged: true, effect: true });
    expect(space.plots[3]).toBe(1000);
    expect(space.rev).toBe(1);
    expect(act(user, space, 'plant', 1100, { index: 3 }).result.message).toBe('이미 씨앗이 심겨 있어요.');
    expect(act(user, space, 'harvest', 1000 + GROW_MS - 1, { index: 3 }).result.message).toBe('아직 수확할 수 없어요.');
    const harvested = act(user, space, 'harvest', 1000 + GROW_MS, { index: 3 });
    expect(harvested.result.ok).toBe(true);
    expect(user.profile.harvest).toBe(1);
    expect(space.plots[3]).toBe(0);
    expect(act(user, space, 'plant', 1200, { index: 6 }).result.message).toBe('이 텃밭 칸은 사용할 수 없어요.');
    expect(act(user, space, 'plant', 1200, { index: '3' }).result.message).toBe('이 텃밭 칸은 사용할 수 없어요.');
    expect(user.profile.receipts.at(-1)?.id).toBe('id-plant-1200');
  });

  test('home pays by the minute until the resident leaves, without exposing coordinates', () => {
    const away = playerAt(0, 0);
    expect(act(away.user, away.space, 'home-enter', 1).result.message).toBe('집 앞에 서면 들어갈 수 있어요.');

    const { user, space } = playerAt(HOME_SPOTS[0]!.x, HOME_SPOTS[0]!.y);
    const startAt = 10_000;
    expect(act(user, space, 'home-enter', startAt).result.ok).toBe(true);
    expect(presence(user, startAt)).toMatchObject({ busy: true, autoWorking: true });
    expect(presence(user, startAt)).not.toHaveProperty('x');
    expect(presence(user, startAt)).not.toHaveProperty('homePaidAt');
    expect(selfState(user.profile, startAt, user.player).homePaidAt).toBe(startAt);
    expect(act(user, space, 'wave', startAt + 500).result.message).toBe('밖으로 나간 뒤 할 수 있어요.');
    expect(settleHome(user.profile, startAt + INCOME_MINUTE_MS - 1)).toBe(false);
    expect(user.profile.coins).toBe(8);
    const firstPay = startAt + INCOME_MINUTE_MS;
    expect(settleHome(user.profile, firstPay)).toBe(true);
    expect(settleHome(user.profile, firstPay)).toBe(false);
    expect(selfState(user.profile, firstPay, user.player)).toMatchObject({
      coins: 9,
      homePaidAt: firstPay,
      busyUntil: 0,
      focusStarted: 0,
      autoWorking: true,
    });

    // A walk pays affection and experience by the minutes it actually lasted.
    expect(act(user, space, 'walk-start', firstPay + 750).result.ok).toBe(true);
    const walkEnd = firstPay + 750 + 5 * INCOME_MINUTE_MS;
    const walked = act(user, space, 'walk-end', walkEnd);
    expect(walked.result.ok).toBe(true);
    expect(walked.result.message).toContain('5분 산책');
    expect(user.profile.xp).toBeGreaterThan(0);
    expect(user.profile.affection).toBeGreaterThan(50);
    // Coins kept arriving at one a minute while the Decko was out.
    expect(user.profile.coins).toBe(14);
    const stop = act(user, space, 'auto-work-stop', walkEnd + 1000);
    expect(stop.result.ok).toBe(true);
    expect(user.profile.homePaidAt).toBe(0);
    expect(selfState(user.profile, walkEnd + 1000, user.player)).not.toHaveProperty('homePaidAt');
    expect(user.player).toMatchObject(HOME_SPOTS[0]!);
    expect(settleHome(user.profile, walkEnd + INCOME_MINUTE_MS * 2)).toBe(false);
    expect(act(user, space, 'walk-start', walkEnd + INCOME_MINUTE_MS * 2).result.ok).toBe(false);
  });

  test('legacy focus expiry settles using the original capped rate without duplicate pay', () => {
    const { user, space } = playerAt(HOME_SPOTS[0]!.x, HOME_SPOTS[0]!.y);
    user.profile.focusStarted = 10_000;
    user.profile.busyUntil = 10_000 + FOCUS_MS;
    expect(closeFocus(user.profile, 22_000)).toBe(true);
    expect(user.profile.coins).toBe(12);
    const later = 10_000 + FOCUS_MS + 5_000;
    expect(act(user, space, 'wave', later).result.ok).toBe(true);
    expect(user.profile.coins).toBe(8 + 12 * 2);
    expect(closeFocus(user.profile, later)).toBe(false);
    expect(user.profile.busyUntil).toBe(0);
  });

  test('buying and placing the planter pot', () => {
    const poor = playerAt(ACTION_PLACES.shop.x, ACTION_PLACES.shop.y);
    expect(act(poor.user, poor.space, 'buy-pot', 0).result.message).toBe('화분을 사려면 15코인이 필요해요.');

    const { user, space } = playerAt(ACTION_PLACES.shop.x, ACTION_PLACES.shop.y, 20);
    expect(act(user, space, 'place-pot', 0).result.message).toBe('내 집 화분 자리로 가야 해요.');
    user.player.x = POT_SPOTS[0]!.x;
    user.player.y = POT_SPOTS[0]!.y;
    expect(act(user, space, 'place-pot', 1).result.message).toBe('놓을 화분이 없어요.');
    user.player.x = ACTION_PLACES.shop.x;
    user.player.y = ACTION_PLACES.shop.y;
    expect(act(user, space, 'buy-pot', 2).result.ok).toBe(true);
    expect(user.profile).toMatchObject({ coins: 5, bought: true, potted: false });
    expect(act(user, space, 'buy-pot', 3).result.message).toBe('이미 화분을 갖고 있어요.');

    user.player.x = POT_SPOTS[0]!.x;
    user.player.y = POT_SPOTS[0]!.y;
    const placed = act(user, space, 'place-pot', 3);
    expect(placed.result.ok).toBe(true);
    expect(placed.publicChanged).toBe(true);
    expect(user.profile).toMatchObject({ bought: false, potted: true });
  });

  test('styling only accepts known values and reports whether anything changed', () => {
    const { user, space } = playerAt(0, 0);
    const unchanged = act(user, space, 'style', 0, { kind: 'red', accessory: 'none', roof: 'original', decor: 'none' });
    expect(unchanged.result.ok).toBe(true);
    expect(unchanged.publicChanged).toBe(false);

    const changed = act(user, space, 'style', 1, {
      kind: 'blue',
      color: '#A6418C',
      accessory: 'flower',
      roof: '#df744d',
      decor: 'lamp',
      bogus: 1,
    });
    expect(changed.publicChanged).toBe(true);
    expect(presence(user, 1).color).toBe('#a6418c');
    expect(act(user, space, 'style', 2, { kind: 'green' }).result.ok).toBe(true);
    expect(selfState(user.profile, 2).color).toBe('#a6418c');
    act(user, space, 'style', 3, { kind: 'blue' });
    expect(user.profile).toMatchObject({ kind: 'blue', accessory: 'flower', roof: '#df744d', decor: 'lamp' });

    const rejected = act(user, space, 'style', 2, {
      kind: 'sparkle',
      color: 'javascript:123',
      accessory: 'hat',
      roof: 'not valid!',
      decor: '<b>',
    });
    expect(rejected.result.ok).toBe(true);
    expect(rejected.publicChanged).toBe(false);
    expect(user.profile).toMatchObject({ kind: 'blue', accessory: 'flower', roof: '#df744d', decor: 'lamp' });
  });

  test('fish require nearby water and a single reel during the bite', () => {
    const { user, space } = playerAt(510, 1290);
    const water = { x: 510, y: 1350 };
    expect(act(user, space, 'cast', 1, { x: 510, y: 1285 }).result.ok).toBe(false);
    expect(act(user, space, 'cast', 2, { x: 510, y: 1550 }).result.ok).toBe(false);
    expect(act(user, space, 'cast', 3, water).result.ok).toBe(true);
    expect(act(user, space, 'reel', 400).result.ok).toBe(false);
    expect(act(user, space, 'cast', 410, water).result.ok).toBe(true);
    expect(act(user, space, 'reel', user.profile.fishing!.biteAt).result.ok).toBe(true);
    expect(act(user, space, 'reel', 4000).result.ok).toBe(false);
    expect(selfState(user.profile, 4000).fish).toBe(1);
  });

  test('shared catches use the server sky and hooked tile, ignoring client species and weather', () => {
    const { user, space } = playerAt(510, 1290);
    const shore = { x: 510, y: 1375 };
    const now = islandDayStart(1) + (ISLAND_DAY_MS * 18) / 24;
    const exact = castLine({ x: 510, y: 1290 }, shore, now)!;
    expect(
      act(user, space, 'cast', now, { ...shore, weather: 'rain', time: 'morning', species: 'catfish' }).result.ok,
    ).toBe(true);
    expect(user.profile.fishing).toEqual(exact);
    expect(FISH[exact.species!].water).toBe('sea');
    expect(act(user, space, 'reel', exact.biteAt, { species: 'catfish' }).result.message).toContain(
      FISH[exact.species!].name,
    );
    expect(selfState(user.profile, exact.biteAt).catches).toEqual({ [exact.species!]: 1 });
  });

  test('only edits that succeed spend pocket items; lifting a bench puts it back', () => {
    const { user, space } = playerAt(500, 500);
    const index = cellAt({ x: 528, y: 522 });
    const place = { index, op: 'place-bench' };
    user.profile.pocket.benches = 0;
    expect(act(user, space, 'tend', 1, place).result.ok).toBe(false);
    expect(groundKind(space.ground, index, 1)).toBe('grass');
    user.profile.pocket.benches = 1;
    expect(act(user, space, 'tend', 2, place).result.ok).toBe(true);
    expect(user.profile.pocket.benches).toBe(0);
    expect(act(user, space, 'tend', 3, { index, op: 'lift-bench' }).result.ok).toBe(true);
    expect(user.profile.pocket.benches).toBe(1);
  });

  test('waves still work outdoors and the removed fountain cannot be used', () => {
    const { user, space } = playerAt(0, 0);
    expect(act(user, space, 'fountain', 0).result.ok).toBe(false);
    expect(act(user, space, 'wave', 0)).toMatchObject({ result: { ok: true }, effect: true, publicChanged: false });
    user.player.x = undefined;
    expect(act(user, space, 'wave', 1).result.ok).toBe(false);
  });
});

describe('text and option sanitizing', () => {
  test('cleanText strips control and bidi characters and enforces length', () => {
    expect(cleanText('  안녕\u0000하세요  ', 24)).toBe('안녕 하세요');
    expect(cleanText('안녕\u0000하세요', 24)).toBe('안녕 하세요');
    expect(cleanText('a\u202eb', 24)).toBe('a b');
    expect(cleanText('x'.repeat(25), 24)).toBeNull();
    expect(cleanText('   ', 24)).toBeNull();
    expect(cleanText(42, 24)).toBeNull();
    expect(cleanText('e\u0301', 24)).toBe('é');
  });

  test('homeOption falls back on anything but slugs and hex colors', () => {
    expect(homeOption('Mint', 'original', true)).toBe('mint');
    expect(homeOption('#ABCDEF', 'original', true)).toBe('#abcdef');
    expect(homeOption('#ABCDEF', 'original')).toBe('original');
    expect(homeOption('a'.repeat(21), 'original', true)).toBe('original');
    expect(homeOption(undefined, 'lamp')).toBe('lamp');
  });
});

describe('eating', () => {
  test('uses up one food and fills hunger, and refuses what is not there', () => {
    const { user, space } = playerAt(0, 0);
    user.profile.hunger = 40;
    expect(act(user, space, 'eat', 1000, { food: 'fruit' }).result).toMatchObject({
      ok: false,
      message: '먹을 게 없어요.',
    });
    user.profile.fruit = 2;
    const eaten = act(user, space, 'eat', 2000, { food: 'fruit' });
    expect(eaten.result).toMatchObject({ ok: true, message: '맛있게 먹었어요. 포만감 46 / 100' });
    expect(user.profile.fruit).toBe(1);
    expect(user.profile.hunger).toBeGreaterThan(40);
    expect(act(user, space, 'eat', 3000, { food: 'stone' }).result).toMatchObject({ ok: false });
  });
});

describe('acorn tree climb in a shared village', () => {
  /** Reports a steady climb to the crown, one spot every 100 ms over `seconds`. */
  const climbTo = (user: User, from: number, seconds: number) => {
    const steps = seconds * 10;
    for (let i = 1; i <= steps; i++) followClimb(user.player.climb!, 6, (CLIMB_COURSE.top * i) / steps, from + i * 100);
    return from + steps * 100;
  };

  test('only a Decko by the squirrel may start, and others see it on the tree', () => {
    const far = playerAt(0, 0);
    expect(act(far.user, far.space, 'climb-start', 1000).result.ok).toBe(false);
    expect(far.user.player.climb).toBeUndefined();

    const { user, space } = playerAt(CLIMB_NPC.x, CLIMB_NPC.y + 14);
    const start = act(user, space, 'climb-start', 1000);
    expect(start).toMatchObject({ refreshPresence: true, result: { ok: true } });
    followClimb(user.player.climb!, 3.2, 1.6, 1500);
    expect(presence(user, 1500).climb).toEqual({ x: 3.2, y: 1.6 });
  });

  test('a believable climb to the crown pays coins and experience once', () => {
    const { user, space } = playerAt(CLIMB_NPC.x, CLIMB_NPC.y, 5);
    act(user, space, 'climb-start', 1000);
    const end = climbTo(user, 1000, CLIMB_MIN_SECONDS + 5);
    const xp = user.profile.xp;
    const done = act(user, space, 'climb-finish', end);
    expect(done.result.ok).toBe(true);
    expect(user.profile.coins).toBe(5 + CLIMB_REWARD);
    expect(user.profile.xp).toBeGreaterThan(xp);
    expect(user.player.climb).toBeUndefined();
    expect(act(user, space, 'climb-finish', end + 10).result.ok).toBe(false);
    expect(user.profile.coins).toBe(5 + CLIMB_REWARD);
  });

  test('a jump straight to the top, a rush or a finish below the crown is not paid', () => {
    const teleport = playerAt(CLIMB_NPC.x, CLIMB_NPC.y, 5);
    act(teleport.user, teleport.space, 'climb-start', 1000);
    followClimb(teleport.user.player.climb!, 6, CLIMB_COURSE.top, 60_000);
    expect(act(teleport.user, teleport.space, 'climb-finish', 61_000).result.ok).toBe(false);

    const rush = playerAt(CLIMB_NPC.x, CLIMB_NPC.y, 5);
    act(rush.user, rush.space, 'climb-start', 1000);
    const end = climbTo(rush.user, 1000, CLIMB_MIN_SECONDS - 10);
    expect(act(rush.user, rush.space, 'climb-finish', end).result.ok).toBe(false);

    const short = playerAt(CLIMB_NPC.x, CLIMB_NPC.y, 5);
    act(short.user, short.space, 'climb-start', 1000);
    const at = climbTo(short.user, 1000, CLIMB_MIN_SECONDS + 5);
    followClimb(short.user.player.climb!, 6, 40.6, at + 100);
    expect(act(short.user, short.space, 'climb-finish', at + 200).result.ok).toBe(false);
    for (const p of [teleport, rush, short]) expect(p.user.profile.coins).toBe(5);
  });
});
