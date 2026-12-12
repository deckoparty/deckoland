import { CART_PRICE, POT_PRICE } from './content';
import { CROP_IDS, CROPS, type CropId, emptyFarmPocket, FARM_CAN_PRICE, FARM_SPRINKLER_PRICE } from './farming';
import type { Gear } from './gear';
import { OUTDOOR_CATALOG, OUTDOOR_STACK_LIMIT, type OutdoorId, outdoorKey, purchaseOutdoor } from './outdoor-catalog';
import { PET_PRICE } from './pet';
import type { Pocket } from './pocket';
import { islandSeason, SEASON_NAMES } from './seasons';

/** One shelf in the village shop. `pocket` is where the bought goods go; `pot` is the one-off doorstep pot. */
export interface ShopItem {
  id: string;
  name: string;
  price: number;
  qty: number;
  /** Bag preview stamp (`PropsPainter.itemPreview`), when the item has one. */
  art?: string;
  tool?: Gear;
  /** Kept once in the bag, like a tool, but not a hotbar tool. */
  once?: true;
  pocket: keyof Pocket | 'pot';
  outdoorId?: OutdoorId;
  note: string;
  farmItem?: CropId | 'can' | 'sprinkler';
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: 'pot', name: '화분', price: POT_PRICE, qty: 1, pocket: 'pot', note: '내 집 앞에 하나' },
  { id: 'seeds', name: '씨앗 봉투', price: 4, qty: 3, pocket: 'seeds', note: '밭에 심어요' },
  { id: 'sapling', name: '묘목', price: 10, qty: 1, art: 'tree', pocket: 'saplings', note: '나무를 심어요' },
  { id: 'flowers', name: '화단', price: 8, qty: 1, art: 'flowers', pocket: 'flowers', note: '밟고 지나가요' },
  { id: 'fence', name: '나무 울타리', price: 6, qty: 2, art: 'fence', pocket: 'fences', note: '2개 묶음' },
  { id: 'mat', name: '돗자리', price: 14, qty: 1, art: 'mat', pocket: 'mats', note: '쉬어 가는 자리' },
  { id: 'bench', name: '벤치', price: 20, qty: 1, art: 'bench', pocket: 'benches', note: '나란히 앉아요' },
  { id: 'lantern', name: '정원등', price: 18, qty: 1, art: 'lantern', pocket: 'lanterns', note: '저녁을 밝혀요' },
  { id: 'mailbox', name: '우체통', price: 30, qty: 1, art: 'mailbox', pocket: 'mailboxes', note: '편지를 남겨요' },
  {
    id: 'cart',
    name: '도토리 수레',
    price: CART_PRICE,
    qty: 1,
    once: true,
    pocket: 'carts',
    note: '페달을 밟아 더 빨리 다녀요',
  },
  {
    id: 'chameleon',
    name: '아기 카멜레온',
    price: PET_PRICE,
    qty: 1,
    once: true,
    pocket: 'chameleons',
    note: '머리 위에서 색이 바뀌어요',
  },
];

const GEAR_ITEMS: readonly ShopItem[] = [
  { id: 'hoe', tool: 'hoe', name: '괭이', price: 4, qty: 1, pocket: 'hoes', note: '밭을 일구거나 풀을 뽑아요' },
  { id: 'rod', tool: 'rod', name: '낚싯대', price: 5, qty: 1, pocket: 'rods', note: '물가에서 줄을 던져요' },
  {
    id: 'path-kit',
    tool: 'path',
    name: '흙길 키트',
    price: 3,
    qty: 1,
    pocket: 'pathKits',
    note: '빈 땅에 길을 놓거나 걷어요',
  },
];

const RESOURCE_TOOLS: readonly ShopItem[] = [
  {
    id: 'axe',
    tool: 'axe',
    name: '도끼',
    price: 4,
    qty: 1,
    pocket: 'axes',
    note: '다 자란 나무에서 목재를 얻어요. 나무는 남아요.',
  },
  {
    id: 'pickaxe',
    tool: 'pickaxe',
    name: '곡괭이',
    price: 4,
    qty: 1,
    pocket: 'pickaxes',
    note: '풀밭의 바위에서 돌을 캐요.',
  },
];

const FARM_TOOLS: readonly ShopItem[] = [
  {
    id: 'watering-can',
    name: '물뿌리개',
    price: FARM_CAN_PRICE,
    qty: 1,
    pocket: 'farm',
    farmItem: 'can',
    once: true,
    note: '하루에 한 번 물을 줘요',
  },
  {
    id: 'sprinkler',
    name: '스프링클러',
    price: FARM_SPRINKLER_PRICE,
    qty: 1,
    pocket: 'farm',
    farmItem: 'sprinkler',
    note: '주위 여덟 칸에 날마다 물을 줘요',
  },
];

export function shopItems(gearMode: boolean, now = Date.now()): readonly ShopItem[] {
  const season = islandSeason(now);
  const seeds: ShopItem[] = CROP_IDS.filter((id) => CROPS[id].season === season).map((id) => {
    const crop = CROPS[id];
    return {
      id: `seed:${id}`,
      name: `${crop.name} 씨앗`,
      price: crop.price,
      qty: 1,
      pocket: 'farm',
      farmItem: id,
      note: `${SEASON_NAMES[season]} · 물 준 날 ${crop.days}일`,
    };
  });
  return [...(gearMode ? GEAR_ITEMS : []), ...SHOP_ITEMS, ...RESOURCE_TOOLS, ...FARM_TOOLS, ...seeds, ...OUTDOOR_ITEMS];
}

function farmShelfOwned(item: ShopItem, pocket: Pocket): number {
  if (item.farmItem === 'can') return pocket.farm?.can ? 1 : 0;
  if (item.farmItem === 'sprinkler') return pocket.farm?.sprinklers ?? 0;
  return item.farmItem ? (pocket.farm?.seeds[item.farmItem] ?? 0) : 0;
}

const OUTDOOR_ITEMS: readonly ShopItem[] = OUTDOOR_CATALOG.map((spec) => ({
  id: outdoorKey(spec.id),
  outdoorId: spec.id,
  name: spec.name,
  price: spec.price,
  qty: 1,
  pocket: 'outdoor',
  note:
    spec.use === 'stairs'
      ? '한 단 높은 길을 이어요'
      : spec.use === 'shore'
        ? '마른 물가에 놓아요'
        : spec.use === 'seat'
          ? '잠깐 쉬어 가요'
          : spec.use === 'light'
            ? '저녁을 밝혀요'
            : '마을에 놓는 장식이에요',
}));

export function shopOwned(item: ShopItem, pocket: Pocket, bought: boolean, potted: boolean): number {
  if (item.pocket === 'pot') return bought || potted ? 1 : 0;
  if (item.pocket === 'outdoor') return item.outdoorId ? (pocket.outdoor?.[item.outdoorId] ?? 0) : 0;
  if (item.pocket === 'farm') return farmShelfOwned(item, pocket);
  return pocket[item.pocket];
}

export const POCKET_MAX = 99;

/** 「씨앗 봉투를」 · 「화분을」: picks 을/를 from the last syllable's final consonant. */
export function withObject(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${code >= 0 && code < 11172 && code % 28 !== 0 ? '을' : '를'}`;
}

export interface Shopper {
  coins: number;
  pocket: Pocket;
  bought: boolean;
  potted: boolean;
}

/** The shelf and both transaction paths must agree, including the last incomplete bundle. */
export function stockLimit(item: ShopItem, have: number): 'owned' | 'full' | null {
  if (item.tool || item.once || item.pocket === 'pot') return have > 0 ? 'owned' : null;
  const limit = item.pocket === 'outdoor' ? OUTDOOR_STACK_LIMIT : POCKET_MAX;
  return have + item.qty > limit ? 'full' : null;
}

export function purchaseMessage(item: ShopItem): string {
  const receipt = `${withObject(item.name)} 샀어요.`;
  return item.pocket === 'pot' ? `${receipt} 집 앞에 놓을 수 있어요.` : receipt;
}

/** Validate before changing stock or charging the shopper. */
export function buyItem(
  who: Shopper,
  id: unknown,
  gearMode = false,
  now = Date.now(),
): { ok: true; item: ShopItem } | { ok: false; message: string } {
  const item = shopItems(gearMode, now).find((x) => x.id === id);
  if (!item) return { ok: false, message: '상점에 없는 물건이에요.' };
  const count = shopOwned(item, who.pocket, who.bought, who.potted);
  const limit = stockLimit(item, count);
  if (limit === 'owned')
    return { ok: false, message: item.pocket === 'pot' ? '이미 화분을 갖고 있어요.' : '이미 가방에 있어요.' };
  if (limit === 'full') return { ok: false, message: '가방에 더 넣을 자리가 없어요.' };
  if (who.coins < item.price) return { ok: false, message: `${item.price}코인이 있어야 살 수 있어요.` };
  if (item.pocket === 'farm') {
    const key = item.farmItem;
    if (!key) return { ok: false, message: '상점에 없는 물건이에요.' };
    const farm = who.pocket.farm ?? emptyFarmPocket();
    who.pocket.farm =
      key === 'can'
        ? { ...farm, can: true }
        : key === 'sprinkler'
          ? { ...farm, sprinklers: count + 1 }
          : { ...farm, seeds: { ...farm.seeds, [key]: count + 1 } };
    who.coins -= item.price;
    return { ok: true, item };
  }
  if (item.pocket === 'outdoor') {
    if (!item.outdoorId) return { ok: false, message: '상점에 없는 물건이에요.' };
    const result = purchaseOutdoor(who.coins, who.pocket.outdoor ?? {}, item.outdoorId);
    if (!result) return { ok: false, message: '가방에 더 넣을 자리가 없어요.' };
    who.coins = result.coins;
    who.pocket.outdoor = result.stock;
    return { ok: true, item };
  }
  who.coins -= item.price;
  if (item.pocket === 'pot') who.bought = true;
  else who.pocket[item.pocket] += item.qty;
  return { ok: true, item };
}
