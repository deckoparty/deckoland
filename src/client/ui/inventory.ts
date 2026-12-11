import type { Tool } from '../../shared/gardening';
import type { Profile } from '../app';

export const QUICK_COUNT = 5;
export const BAG_SIZE = 20;
const FIELD = {
  seeds: 'seeds',
  tree: 'saplings',
  bench: 'benches',
  mat: 'mats',
  flowers: 'flowers',
  fence: 'fences',
  lantern: 'lanterns',
  mailbox: 'mailboxes',
  hoe: 'hoes',
  rod: 'rods',
  path: 'pathKits',
  axe: 'axes',
  pickaxe: 'pickaxes',
} as const;
export type ToolItem = Exclude<keyof typeof FIELD, 'seeds'>;
export type Item = ToolItem | 'seeds' | 'harvest' | 'fruit' | 'fish' | 'pot' | 'wood' | 'stone' | 'cart' | 'chameleon';

export const ITEM_LABEL: Record<Item, string> = {
  seeds: '씨앗',
  harvest: '작물',
  fruit: '과일',
  fish: '물고기',
  stone: '돌',
  wood: '목재',
  pot: '화분',
  tree: '묘목',
  bench: '벤치',
  mat: '돗자리',
  flowers: '화단',
  fence: '나무 울타리',
  lantern: '정원등',
  mailbox: '우체통',
  hoe: '괭이',
  rod: '낚싯대',
  path: '흙길',
  axe: '도끼',
  pickaxe: '곡괭이',
  cart: '도토리 수레',
  chameleon: '아기 카멜레온',
};
const ITEMS = Object.keys(ITEM_LABEL) as Item[];

export function itemCount(
  profile: Pick<Profile, 'pocket' | 'harvest' | 'fruit' | 'fish' | 'bought' | 'potted'>,
  key: Item,
): number {
  if (key === 'harvest' || key === 'fruit' || key === 'fish') return profile[key];
  if (key === 'wood' || key === 'stone') return profile.pocket[key];
  if (key === 'pot') return profile.bought && !profile.potted ? 1 : 0;
  if (key === 'cart') return profile.pocket.carts;
  if (key === 'chameleon') return profile.pocket.chameleons;
  return profile.pocket[FIELD[key]];
}
export function itemTool(item: Item | null | undefined): Tool | null {
  return item && item !== 'seeds' && Object.hasOwn(FIELD, item) ? (item as ToolItem) : null;
}

export function decodeBag(raw: unknown): (Item | null)[] {
  const values = Array.isArray(raw) ? raw : [];
  const seen = new Set<Item>();
  return Array.from({ length: BAG_SIZE }, (_, i) => {
    const item = values[i] as Item;
    if (!Object.hasOwn(ITEM_LABEL, item) || seen.has(item)) return null;
    seen.add(item);
    return item;
  });
}

export function arrangeBag(saved: readonly (Item | null)[], count: (item: Item) => number): (Item | null)[] {
  const items = saved.map((item) => (item && count(item) > 0 ? item : null));
  for (const item of ITEMS) {
    if (count(item) <= 0 || items.includes(item)) continue;
    // A new cart or pet is toggled from the quick row, so it takes a free quick slot first.
    const quick = item === 'cart' || item === 'chameleon' ? items.indexOf(null) : -1;
    const at = quick >= 0 && quick < QUICK_COUNT ? quick : items.indexOf(null, QUICK_COUNT);
    const place = at < 0 ? items.indexOf(null) : at;
    if (place >= 0) items[place] = item;
  }
  return items;
}

const RESOURCE_ART = {
  stone:
    '<path d="m5 29 7-12 16-3 12 9 3 10-14 6-20-3z" fill="#808d80" stroke="#5f6b60" stroke-width="1.7"/><path d="m13 19 16-3 9 8-12 5-17-2z" fill="#bec0a6"/><path d="m26 29 12-5 4 9-13 5z" fill="#697d74"/>',
  wood: '<path d="m9 20 20-11 11 11-22 14z" fill="#aa8052" stroke="#765637" stroke-width="1.7"/><path d="m11 28 22-11 8 11-20 12z" fill="#95704b" stroke="#765637" stroke-width="1.7"/><ellipse cx="18" cy="34" rx="7" ry="5.5" transform="rotate(18 18 34)" fill="#e7b984" stroke="#765637" stroke-width="1.5"/><ellipse cx="13" cy="24" rx="7" ry="5.5" transform="rotate(21 13 24)" fill="#f1c58e" stroke="#765637" stroke-width="1.5"/><path d="m11 24 4 1m0 9 5 1" stroke="#a67a51" stroke-width="1.2" stroke-linecap="round"/>',
  harvest:
    '<path fill="#79a05d" d="M23 24c-1-9-6-13-13-14 0 7 4 13 10 15m5-2c1-9 6-16 13-18 1 8-4 15-10 20"/><path fill="#cc8560" d="M12 27c1-6 9-7 15-4s8 5 4 10L17 46c-3 2-7 1-6-4z"/><path stroke="#f1aa78" d="m14 36 6 2m-4-10 7 3" stroke-width="1.5"/>',
  fruit:
    '<path fill="#a54e48" d="M24 15c-7-7-17-2-18 7-1 13 7 22 14 19l5-1 5 1c7 2 14-9 14-18 0-8-9-14-20-8"/><path fill="#d87763" d="M19 15C8 12 5 25 9 31c1 2 4-5 9-9 4-4 9-5 1-7"/><path stroke="#766846" d="m24 16 2-8" stroke-width="2" stroke-linecap="round"/><path fill="#88a260" d="M25 12c0-5 4-8 11-6-2 5-6 7-11 6"/>',
  fish: '<path fill="#5f8d91" d="M14 20 2 13v23l12-8c11 16 25 7 32-3-6-13-23-17-32-5"/><path fill="#9abcb4" d="M15 25c10 9 20 8 29 0-6 13-22 15-29 0"/><path fill="#5a7770" d="M26 17c-4-5-9-6-13-4l6 7"/><circle fill="#344d49" cx="35" cy="22" r="1.6"/>',
};
export function resourceArt(item: keyof typeof RESOURCE_ART): string {
  return `<svg viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${RESOURCE_ART[item]}</svg>`;
}
