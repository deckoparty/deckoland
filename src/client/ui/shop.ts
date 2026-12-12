import {
  OUTDOOR_GROUPS,
  type OutdoorGroup,
  type OutdoorId,
  outdoorKey,
  outdoorSpec,
} from '../../shared/outdoor-catalog';
import { islandSeason } from '../../shared/seasons';
import { type ShopItem, shopItems, shopOwned, stockLimit } from '../../shared/shop';
import type { Game } from '../app';
import { cartPreview } from '../render/cart-art';
import { petPreview } from '../render/pet-art';
import type { PropsPainter } from '../render/props';
import { buttonEl, el } from './dom';
import { drawFarmShopIcon, drawShopIcon } from './shop-icons';
import { toolArt } from './tool-art';

const shelves: Record<OutdoorGroup, [string, OutdoorId]> = {
  routes: ['길', 'trail-marker'],
  plaza: ['광장', 'fountain'],
  play: ['놀이', 'slide'],
  shore: ['물가', 'parasol'],
  garden: ['정원', 'planter-box'],
  camp: ['야영', 'picnic-basket'],
};

function canvas() {
  const art = document.createElement('canvas');
  art.width = 128;
  art.height = 84;
  art.setAttribute('aria-hidden', 'true');
  return art;
}

function preview(item: ShopItem, painter: PropsPainter, gearMode: boolean) {
  if (item.tool) {
    const art = document.createElement('span');
    art.className = 'shop-tool-art';
    art.innerHTML = toolArt(item.tool);
    return art;
  }
  const art = canvas();
  if (item.id === 'cart') cartPreview(art);
  else if (item.id === 'chameleon') petPreview(art);
  else if (item.farmItem) drawFarmShopIcon(art, item.farmItem);
  else if (item.outdoorId || item.art || gearMode)
    painter.itemPreview(art, item.art ?? (item.id === 'pot' ? 'planter' : item.id));
  else drawShopIcon(art, item.id);
  return art;
}

export function mountShop(game: Game, painter: PropsPainter) {
  const tabs = el('outdoorShop');
  const list = el('shopItems');
  const buy = buttonEl('shopBuy');
  const receipt = el('shopReceipt');
  let shelf: OutdoorGroup | 'general' = 'general';
  let selected: ShopItem | undefined;
  let season: string;
  let stock = '';

  for (const [id, name] of [['general', '기본 물건'], ...OUTDOOR_GROUPS] as const) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.value = id;
    tab.title = name;
    tab.setAttribute('aria-label', name);
    const icon = canvas();
    if (id === 'general') drawShopIcon(icon, 'seeds');
    else painter.itemPreview(icon, outdoorKey(shelves[id][1]));
    tab.append(icon, id === 'general' ? '잡화' : shelves[id][0]);
    tab.onclick = () => {
      if (shelf === id) return;
      shelf = id;
      open();
    };
    tabs.append(tab);
  }

  function select(item: ShopItem) {
    selected = item;
    receipt.textContent = '';
    for (const option of list.querySelectorAll('button')) {
      option.setAttribute('aria-pressed', String(option.value === item.id));
    }
    stock = '';
    refresh();
  }

  // Keep the shelf nodes, scroll position and focus when only the balance or stock changes.
  function open() {
    const now = game.worldNow();
    season = islandSeason(now);
    for (const tab of tabs.querySelectorAll('button')) tab.setAttribute('aria-pressed', String(tab.value === shelf));
    const items = shopItems(game.gearMode, now).filter((item) =>
      item.outdoorId ? outdoorSpec(item.outdoorId)?.group === shelf : shelf === 'general',
    );
    list.replaceChildren(
      ...items.map((item) => {
        const li = document.createElement('li');
        const option = document.createElement('button');
        option.type = 'button';
        option.value = item.id;
        option.setAttribute('aria-label', `${item.name} ${item.price}코인`);
        option.onclick = () => select(item);
        const price = document.createElement('span');
        price.className = 'shop-price';
        price.textContent = String(item.price);
        option.append(preview(item, painter, game.gearMode), item.name, price);
        li.append(option);
        return li;
      }),
    );
    list.scrollTop = 0;
    select(items[0]!);
  }

  function refresh() {
    if (islandSeason(game.worldNow()) !== season) return open();
    const item = selected;
    if (!item) return;
    const { coins, pocket, bought, potted } = game.state;
    const have = shopOwned(item, pocket, bought, potted);
    const pending = game.actionPending.has(`buy:${item.id}:`);
    const signature = `${coins}:${have}:${pending}`;
    if (stock === signature) return;
    stock = signature;
    el('shopCoins').textContent = String(coins);
    el('shopName').textContent = item.qty > 1 ? `${item.name} ×${item.qty}` : item.name;
    el('shopOwned').textContent = `보유 ×${have}`;
    el('shopNote').textContent = item.note;
    const limit = stockLimit(item, have);
    const short = item.price - coins;
    const blocked = pending
      ? '확인 중…'
      : limit === 'owned'
        ? '샀어요'
        : limit
          ? '가방 가득'
          : short > 0
            ? `${short}코인 부족`
            : '';
    buy.textContent = blocked || `${item.price}코인에 사기`;
    buy.setAttribute('aria-label', `${item.name} ${buy.textContent}`);
    buy.disabled = !!blocked;
  }
  buy.onclick = () => {
    if (selected) game.buy(selected.id);
    refresh();
  };
  return { open, refresh };
}
