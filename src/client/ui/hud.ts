// DOM HUD: buttons, drawer panels, chat, toasts and the throttled status readout.

import { avatarColor } from '../../shared/avatar';
import { MAX_PLAYERS } from '../../shared/content';
import { CROPS, type CropId } from '../../shared/farming';
import { FISH, FISH_IDS, fishingPhase, waterLabels } from '../../shared/fishing';
import { cellCenter, type Tool } from '../../shared/gardening';
import { isGear } from '../../shared/gear';
import { levelProgress, viewGrowth } from '../../shared/growth';
import { incomeRate } from '../../shared/income';
import { resolveSky, TIME_NAMES } from '../../shared/island-sky';
import type { Point } from '../../shared/map';
import { OUTDOOR_GROUPS, outdoorFromKey, outdoorSpec } from '../../shared/outdoor-catalog';
import { islandDay, SEASON_NAMES, validSeason } from '../../shared/seasons';
import { type ShopItem, shopItems, shopOwned } from '../../shared/shop';
import { googleSignIn } from '../account';
import type { Game, ModalName, Profile } from '../app';
import { APP_MODE, petImage, startWalk } from '../desktop';
import { isIosApp, shareFromApp, watchAppInvites } from '../mobile';
import { leaveWorld, type NetHooks } from '../net';
import { canUsePasskeys } from '../passkeys';
import { previewPrefix } from '../preview-mode';
import { cartPreview } from '../render/cart-art';
import { petPreview } from '../render/pet-art';
import type { PropsPainter } from '../render/props';
import { forecast, type Sky } from '../render/weather';
import { loadObject, storeObject } from '../world-library';
import { arrival, inviteCode, inviteLink } from './arrival';
import { deckoColor } from './decko-color';
import { buttonEl, canvasEl, el, inputEl, selectEl } from './dom';
import { Input } from './input';
import {
  arrangeBag,
  BAG_SIZE,
  decodeBag,
  farmItemChoice,
  ITEM_LABEL,
  type Item,
  itemCount,
  itemTool,
  POCKET_ROWS,
  QUICK_COUNT,
  resourceArt,
} from './inventory';
import { mapClick, paintMap } from './island-map';
import { villageMail } from './mail';
import { toolArt } from './tool-art';

/** Tiny illustrations give farm goods recognizable shelf silhouettes. */
function drawFarmShopIcon(canvas: HTMLCanvasElement, item: NonNullable<ShopItem['farmItem']>): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#64574228';
  g.beginPath();
  g.ellipse(64, 70, 28, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (item === 'can') {
    g.lineWidth = 6;
    g.strokeStyle = '#617c78';
    g.beginPath();
    g.arc(88, 45, 12, -Math.PI * 0.7, Math.PI * 0.65);
    g.moveTo(46, 55);
    g.lineTo(29, 32);
    g.lineTo(21, 34);
    g.stroke();
    g.fillStyle = '#829d95';
    g.beginPath();
    g.roundRect(43, 35, 46, 29, 8);
    g.fill();
    g.fillStyle = '#496763';
    g.beginPath();
    g.ellipse(64, 37, 13, 4, 0, 0, Math.PI * 2);
    g.fill();
    return;
  }
  if (item === 'sprinkler') {
    g.lineWidth = 5;
    g.strokeStyle = '#617c78';
    g.beginPath();
    g.moveTo(65, 63);
    g.lineTo(65, 38);
    g.moveTo(45, 35);
    g.lineTo(84, 35);
    g.stroke();
    g.fillStyle = '#829d95';
    g.beginPath();
    g.roundRect(55, 51, 20, 14, 4);
    g.fill();
    g.fillStyle = '#8ab5b7';
    for (const [x, y] of [
      [40, 29],
      [32, 24],
      [89, 28],
      [98, 25],
    ] as const) {
      g.beginPath();
      g.arc(x, y, 2.3, 0, Math.PI * 2);
      g.fill();
    }
    return;
  }
  g.fillStyle = '#d6b787';
  g.beginPath();
  g.roundRect(43, 16, 42, 51, 6);
  g.fill();
  g.fillStyle = '#f3e3b7';
  g.fillRect(46, 28, 36, 28);
  g.fillStyle = `#${CROPS[item].color.toString(16).padStart(6, '0')}`;
  g.beginPath();
  g.ellipse(61, 43, 6, 8, -0.5, 0, Math.PI * 2);
  g.ellipse(70, 45, 4, 6, 0.5, 0, Math.PI * 2);
  g.fill();
}

function drawFarmProduceIcon(canvas: HTMLCanvasElement, id: CropId): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.fillStyle = '#64574228';
  g.beginPath();
  g.ellipse(64, 70, 28, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `#${CROPS[id].color.toString(16).padStart(6, '0')}`;
  g.beginPath();
  if (id === 'carrot' || id === 'radish') {
    g.moveTo(49, 37);
    g.quadraticCurveTo(71, 28, 82, 44);
    g.quadraticCurveTo(68, 62, 47, 68);
    g.quadraticCurveTo(42, 68, 49, 37);
  } else g.ellipse(65, 49, id === 'watermelon' || id === 'pumpkin' ? 27 : 19, 18, -0.18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#63835d';
  g.beginPath();
  g.ellipse(65, 32, 13, 5, -0.52, 0, Math.PI * 2);
  g.ellipse(57, 31, 9, 4.5, 0.52, 0, Math.PI * 2);
  g.fill();
}

/** Seeds and the doorstep pot have no bag stamp; a small drawn icon stands in. */
function drawShopIcon(canvas: HTMLCanvasElement, id: string): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (id === 'pot') {
    g.fillStyle = '#c8734a';
    g.beginPath();
    g.moveTo(42, 44);
    g.lineTo(86, 44);
    g.lineTo(80, 78);
    g.lineTo(48, 78);
    g.closePath();
    g.fill();
    g.fillStyle = '#a95c3a';
    g.fillRect(38, 40, 52, 8);
    g.fillStyle = '#5fae5a';
    for (const [x, y, r] of [
      [56, 30, 11],
      [72, 28, 12],
      [64, 18, 10],
    ] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f2c94c';
    g.beginPath();
    g.arc(64, 22, 5, 0, Math.PI * 2);
    g.fill();
    return;
  }
  // seed packet
  g.fillStyle = '#f4e2b3';
  g.fillRect(40, 10, 48, 66);
  g.fillStyle = '#7fbf6a';
  g.fillRect(40, 10, 48, 22);
  g.fillStyle = '#e46f55';
  g.beginPath();
  g.arc(64, 50, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#8a6a44';
  for (const [x, y] of [
    [52, 66],
    [64, 68],
    [76, 65],
  ] as const) {
    g.beginPath();
    g.ellipse(x, y, 3, 2, 0.4, 0, Math.PI * 2);
    g.fill();
  }
}

const VILLAGE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.4 3.2 14.6 0 18M12 3c-3.2 3.4-3.2 14.6 0 18"/></svg>';

/** Action-button copy per spot. */
const ACTION_LABELS: Record<string, string> = {
  harbor: '다른 마을 가기',
  home: '집에 들어가기',
  shop: '상점 들어가기',
  hut: '오두막 들어가기',
  climb: '다람이에게 말 걸기',
  plaza: '채팅 열기',
  pot: '화분 놓기',
};

const TOOL_LABEL: Record<Tool, string> = {
  hand: '맨손',
  hoe: '괭이',
  path: '흙길',
  tree: '묘목',
  bench: '벤치',
  mat: '돗자리',
  rod: '낚싯대',
  axe: '도끼',
  pickaxe: '곡괭이',
  flowers: '화단',
  fence: '나무 울타리',
  lantern: '정원등',
  mailbox: '우체통',
};
const WEATHER_LABEL: Record<string, string> = { clear: '맑음', rain: '비', snow: '눈' };
const twoDigits = (n: number): string => String(n).padStart(2, '0');

export interface Hud {
  input: Input;
  /** Server events that need a DOM repaint. */
  hooks: NetHooks;
  /** Called a few times a second by the scene. */
  refresh(sky: Sky): void;
}

export function createHud(game: Game, painter: PropsPainter, focusCanvas: () => void, enterWorld: () => void): Hud {
  const dockButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-go]')];
  const toolButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  let input: Input;
  let backToMenu = false;
  let passkeyWait = 0;
  let passkeyPending = false;
  const drawer = document.querySelector<HTMLDialogElement>('#drawer')!;
  const dye = deckoColor(el('avatarColor'), (color) => {
    if (!game.draft) return;
    game.draft.color = color;
    drawStyle();
  });
  const chat = el('chat');
  const chatToggle = buttonEl('chatToggle');
  const chatInput = inputEl('chatInput');
  if (__IOS_SOLO__) chatToggle.hidden = buttonEl('villageShare').hidden = true;
  let displayedUnread = 0;
  const slotNav = el('quickSlots');
  const slotsPicker = el('bagSlots');
  const bagButton = buttonEl('islandBagButton');
  const inventoryHint = el('inventoryHint');
  const bagPetAction = buttonEl('bagPetAction');
  const quickRowLabel = document.createElement('span');
  quickRowLabel.className = 'inventory-quick-label';
  quickRowLabel.textContent = '빠른 슬롯';
  quickRowLabel.setAttribute('aria-hidden', 'true');
  slotsPicker.append(quickRowLabel);
  const legacyBarButtons = toolButtons.filter((b) => b.closest('#toolBar'));
  const legacyBag = document.querySelector<HTMLElement>('.bag-legacy')!;
  let slots = decodeBag(undefined);
  let slotsKey = '';
  let activeSlot = -1;
  let moving = -1;
  let pocketPage = 0;
  const bagIndex = (i: number) => (i < QUICK_COUNT ? i : i + pocketPage * POCKET_ROWS);
  let drag:
    | {
        from: number;
        button: HTMLElement;
        pointer: number;
        x: number;
        y: number;
        ghost?: HTMLElement;
        over?: HTMLElement;
      }
    | undefined;
  let swallowDragClick = false;
  let drawnStock = '';

  function bagCount(item: Item): number {
    // Older worlds already had these three tools without tracking them as purchases.
    if (!game.gearMode && (item === 'hoe' || item === 'rod' || item === 'path'))
      return Math.max(1, itemCount(game.state, item));
    return itemCount(game.state, item);
  }

  function readSlots(): void {
    const key = `${previewPrefix}slots:${game.soloId ?? game.activeRoom}:${game.slot}`;
    if ((game.soloId || game.activeRoom) && key !== slotsKey) {
      slotsKey = key;
      slots = decodeBag(loadObject(key).items);
      activeSlot = moving = -1;
      pocketPage = 0;
      drawnStock = '';
    }
    const { pocket, harvest, fruit, fish, bought, potted } = game.state;
    const stock = JSON.stringify([pocket, harvest, fruit, fish, bought, potted]);
    if (stock !== drawnStock) {
      const equipped = slots[activeSlot];
      slots = arrangeBag(slots, bagCount);
      drawnStock = stock;
      if (equipped && !slots.includes(equipped)) {
        activeSlot = -1;
        game.tool = 'hand';
        game.farmSelection = null;
      }
      if (
        (game.farmSelection?.op === 'sow' && !pocket.farm?.seeds[game.farmSelection.crop!]) ||
        (game.farmSelection?.op === 'place-sprinkler' && !pocket.farm?.sprinklers)
      )
        game.farmSelection = null;
    }
  }

  function itemCell() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quick-item';
    const art = document.createElement('span');
    art.className = 'quick-art';
    art.setAttribute('aria-hidden', 'true');
    const count = document.createElement('span');
    count.className = 'item-count';
    count.setAttribute('aria-hidden', 'true');
    button.append(art, count);
    return { button, art, count };
  }
  const hotbar = Array.from({ length: QUICK_COUNT }, (_, i) => {
    const cell = itemCell();
    cell.button.dataset.quickSlot = String(i);
    const key = document.createElement('kbd');
    key.setAttribute('aria-hidden', 'true');
    key.textContent = String(i + 1);
    cell.button.append(key);
    cell.button.onclick = () => useSlot(i);
    slotNav.append(cell.button);
    return { ...cell, key };
  });
  const bagCells = Array.from({ length: BAG_SIZE }, (_, i) => {
    const cell = itemCell();
    cell.button.dataset.bagCell = String(i);
    if (i < QUICK_COUNT) cell.button.dataset.quickRow = '';
    cell.button.onclick = (event) => {
      if (swallowDragClick) return;
      const absolute = bagIndex(i);
      if (APP_MODE) return askUse(absolute);
      const key = slots[absolute];
      const farm = farmItemChoice(key);
      const outdoor = key ? outdoorFromKey(key) : undefined;
      if (moving < 0 && (farm || outdoor) && !event.shiftKey) {
        activeSlot = absolute < QUICK_COUNT ? absolute : -1;
        closePanel();
        if (outdoor) game.chooseOutdoor(outdoor);
        else if (farm) game.chooseFarm(farm.op, 'crop' in farm ? farm.crop : undefined);
        focusCanvas();
        drawSlots();
        return;
      }
      if (moving < 0) moving = slots[absolute] ? absolute : -1;
      else if (moving !== absolute) {
        moveItem(moving, absolute);
        return;
      } else moving = -1;
      drawSlots();
      if (event.detail === 0 && !event.shiftKey && slots[moving] === 'chameleon') bagPetAction.focus();
    };
    slotsPicker.append(cell.button);
    return cell;
  });

  // App window: tapping a thing in the storage asks whether to use it, instead of arranging slots.
  const itemAsk = el('itemAsk');
  const closeAsk = (): void => {
    itemAsk.hidden = true;
  };
  function showAsk(text: string, yes: () => string | undefined): void {
    el('itemAskText').textContent = text;
    el('itemAskButtons').hidden = false;
    itemAsk.hidden = false;
    buttonEl('itemAskYes').onclick = () => {
      const result = yes();
      if (result) {
        el('itemAskText').textContent = result;
        el('itemAskButtons').hidden = true;
      } else closeAsk();
    };
    buttonEl('itemAskNo').onclick = closeAsk;
  }
  function showNote(text: string): void {
    showAsk(text, () => undefined);
    el('itemAskButtons').hidden = true;
  }
  function askUse(index: number): void {
    const item = slots[index];
    closeAsk();
    if (!item) return;
    const name = ITEM_LABEL[item];
    if (item === 'fruit' || item === 'fish' || item === 'harvest') {
      showAsk(`${name}을(를) 먹을까요?`, () => game.eat(item));
      return;
    }
    if (item === 'chameleon') {
      showAsk(game.petShown ? '카멜레온을 가방에서 쉬게 할까요?' : '카멜레온과 함께 다닐까요?', () => {
        togglePet();
        return undefined;
      });
      return;
    }
    const outdoor = outdoorFromKey(item);
    if (outdoor) {
      showAsk(`${name}을(를) 놓을까요?`, () => {
        closePanel();
        game.chooseOutdoor(outdoor);
        return undefined;
      });
      return;
    }
    const farm = farmItemChoice(item);
    if (farm) {
      showAsk(`${name}을(를) 쓸까요?`, () => {
        closePanel();
        game.chooseFarm(farm.op, 'crop' in farm ? farm.crop : undefined);
        return undefined;
      });
      return;
    }
    if (item === 'seeds') {
      if (!game.sowSpot()) {
        showNote('여기선 못 써요. 밭에서 써 보세요.');
        return;
      }
      showAsk('씨앗을 심을까요?', () => {
        equip('hand');
        closePanel();
        if (!game.useSeeds()) game.notice('여기선 못 써요.');
        return undefined;
      });
      return;
    }
    if (item === 'cart') {
      toggleCart();
      return;
    }
    const tool = itemTool(item);
    if (!tool) {
      showNote(`${name}은(는) 여기선 쓸 수 없어요.`);
      return;
    }
    if (!game.canEquip(tool)) {
      showNote('상점에서 먼저 사야 해요.');
      return;
    }
    equip(tool);
    closePanel();
  }

  function moveItem(from: number, to: number): void {
    if (from === to || !slots[from]) return;
    while (slots.length <= to) slots.push(null);
    [slots[from], slots[to]] = [slots[to] ?? null, slots[from] ?? null];
    if (activeSlot === from || activeSlot === to) {
      const next = activeSlot === from ? to : from;
      activeSlot = next < QUICK_COUNT ? next : -1;
      if (activeSlot < 0) {
        game.tool = 'hand';
        game.farmSelection = null;
      }
    }
    if (slotsKey) storeObject(slotsKey, { items: slots });
    moving = -1;
    drawSlots();
  }

  const bagCellAt = (x: number, y: number): HTMLElement | undefined => {
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-bag-cell]');
    return cell && slotsPicker.contains(cell) ? cell : undefined;
  };
  slotsPicker.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || APP_MODE) return;
    const cell = bagCellAt(e.clientX, e.clientY);
    if (!cell) return;
    const from = Number(cell.dataset.bagCell);
    if (slots[from]) {
      drag = { from, button: cell, pointer: e.pointerId, x: e.clientX, y: e.clientY };
      cell.setPointerCapture(e.pointerId);
    }
  });
  slotsPicker.addEventListener('pointermove', (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.ghost = document.createElement('span');
      drag.ghost.className = 'inventory-ghost';
      const item = slots[drag.from] ?? null;
      const art = document.createElement('span');
      art.className = 'quick-art';
      drawSlotArt(art, item);
      drag.ghost.append(art);
      drawer.append(drag.ghost);
      drag.button.dataset.dragging = '';
      moving = -1;
      drawSlots();
    }
    const next = bagCellAt(e.clientX, e.clientY);
    if (drag.over !== next) {
      drag.over?.removeAttribute('data-drop');
      drag.over = next;
      if (next) next.dataset.drop = '';
    }
    drag.ghost.style.left = `${e.clientX}px`;
    drag.ghost.style.top = `${e.clientY}px`;
  });
  function finishDrag(e?: PointerEvent, drop = false): void {
    if (!drag || (e && drag.pointer !== e.pointerId)) return;
    if (drag.ghost) {
      const cell = e && drop ? bagCellAt(e.clientX, e.clientY) : undefined;
      drag.ghost.remove();
      drag.button.removeAttribute('data-dragging');
      drag.over?.removeAttribute('data-drop');
      if (cell) moveItem(drag.from, Number(cell.dataset.bagCell));
      swallowDragClick = true;
      setTimeout(() => {
        swallowDragClick = false;
      }, 0);
    }
    drag = undefined;
  }
  slotsPicker.addEventListener('pointerup', (e) => finishDrag(e, true));
  slotsPicker.addEventListener('pointercancel', (e) => finishDrag(e));
  slotsPicker.addEventListener('lostpointercapture', (e) => finishDrag(e));
  slotsPicker.addEventListener('contextmenu', (e) => e.preventDefault());

  function drawSlotArt(art: HTMLElement, item: Item | null): void {
    if (art.dataset.item === (item ?? 'empty')) return;
    art.replaceChildren();
    art.dataset.item = item ?? 'empty';
    if (!item) return;
    if (isGear(item)) art.innerHTML = toolArt(item);
    else if (item === 'harvest' || item === 'fruit' || item === 'fish' || item === 'stone' || item === 'wood')
      art.innerHTML = resourceArt(item);
    else {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 84;
      if (item === 'cart') cartPreview(canvas);
      else if (item === 'chameleon') petPreview(canvas);
      else if (item.startsWith('farm:produce:')) drawFarmProduceIcon(canvas, item.slice(13) as CropId);
      else if (item.startsWith('farm:'))
        drawFarmShopIcon(canvas, item.split(':').at(-1) as NonNullable<ShopItem['farmItem']>);
      else painter.itemPreview(canvas, item === 'pot' ? 'planter' : item);
      art.append(canvas);
    }
  }
  function drawCell(cell: ReturnType<typeof itemCell>, i: number, outside: boolean): void {
    const item = slots[i] ?? null;
    const count = item ? bagCount(item) : 0;
    const label = item ? ITEM_LABEL[item] : '비어 있음';
    const aria = `${outside ? '슬롯' : '가방'} ${i + 1}: ${label}${count > 1 ? `, ${count}개` : ''}`;
    if (cell.button.getAttribute('aria-label') !== aria) cell.button.setAttribute('aria-label', aria);
    cell.button.setAttribute(
      'aria-pressed',
      String(
        outside
          ? item === 'cart'
            ? game.riding
            : item === 'chameleon'
              ? game.petShown
              : i === activeSlot &&
                (item?.startsWith('outdoor:')
                  ? game.outdoorMode?.id === outdoorFromKey(item)
                  : farmItemChoice(item)
                    ? !!game.farmSelection
                    : !game.outdoorMode &&
                      (item ? itemTool(item) === game.tool : game.tool === 'hand' && !game.farmSelection))
          : i === moving,
      ),
    );
    cell.button.toggleAttribute('data-empty', !item);
    if (cell.count.textContent !== (count > 1 ? String(count) : ''))
      cell.count.textContent = count > 1 ? String(count) : '';
    drawSlotArt(cell.art, item);
  }

  function drawSlots(): void {
    const show = game.bagGrid;
    slotNav.hidden = slotsPicker.hidden = bagButton.hidden = !show;
    legacyBag.hidden = show;
    document.body.toggleAttribute('data-gear-slots', show);
    for (const b of legacyBarButtons) b.hidden = show;
    buttonEl('bagButton').hidden = show;
    el('equipped').hidden = show && game.tool === 'hand';
    if (!show) {
      bagPetAction.hidden = true;
      return;
    }
    readSlots();
    for (const [i, cell] of hotbar.entries()) {
      drawCell(cell, i, true);
      cell.key.hidden = !slots[i];
    }
    if (game.modal !== 'bag') return;
    const pages = Math.max(1, Math.ceil((slots.length - QUICK_COUNT) / POCKET_ROWS));
    pocketPage = Math.min(pages - 1, pocketPage);
    el('pocketPages').hidden = pages === 1;
    el('pocketPage').textContent = `${pocketPage + 1} / ${pages}`;
    buttonEl('pocketPrev').disabled = pocketPage === 0;
    buttonEl('pocketNext').disabled = pocketPage >= pages - 1;
    for (const [i, cell] of bagCells.entries()) {
      const absolute = bagIndex(i);
      cell.button.dataset.bagCell = String(absolute);
      drawCell(cell, absolute, false);
    }
    const picked = moving >= 0 ? slots[moving] : null;
    bagPetAction.hidden = picked !== 'chameleon';
    if (!bagPetAction.hidden) bagPetAction.textContent = game.petShown ? '가방에서 쉬기' : '함께 다니기';
    const hint =
      picked && picked !== 'chameleon'
        ? `${ITEM_LABEL[picked]} · 옮길 칸을 골라요.`
        : APP_MODE
          ? '물건을 누르면 쓸 수 있어요.'
          : '';
    inventoryHint.hidden = !hint;
    if (inventoryHint.textContent !== hint) inventoryHint.textContent = hint;
  }

  buttonEl('pocketPrev').onclick = () => {
    pocketPage--;
    drawSlots();
  };
  buttonEl('pocketNext').onclick = () => {
    pocketPage++;
    drawSlots();
  };

  function useSlot(index: number): void {
    if (game.indoors || index < 0 || index >= QUICK_COUNT) return;
    readSlots();
    const item = slots[index];
    const outdoor = item ? outdoorFromKey(item) : undefined;
    if (outdoor) {
      if (game.outdoorMode?.id === outdoor && activeSlot === index) {
        activeSlot = -1;
        game.cancelOutdoor();
      } else {
        if (game.modal === 'bag') closePanel();
        activeSlot = index;
        game.chooseOutdoor(outdoor);
      }
      focusCanvas();
      drawSlots();
      return;
    }
    const farming = farmItemChoice(slots[index]);
    if (farming) {
      if (game.farmSelection && activeSlot === index) {
        activeSlot = -1;
        game.farmSelection = null;
      } else {
        activeSlot = index;
        if (game.modal === 'bag') closePanel();
        game.chooseFarm(farming.op, 'crop' in farming ? farming.crop : undefined);
      }
      focusCanvas();
      drawSlots();
      return;
    }
    if (slots[index] === 'chameleon') return void togglePet();
    game.farmSelection = null;
    game.cancelOutdoor();
    if (slots[index] === 'cart') return void toggleCart();
    const tool = itemTool(slots[index]);
    if (!tool || !game.canEquip(tool)) {
      activeSlot = slots[index] ? -1 : index;
      equip('hand');
      return;
    }
    if (activeSlot === index && game.tool === tool) {
      activeSlot = -1;
      equip('hand');
    } else {
      activeSlot = index;
      equip(tool);
    }
  }
  function cycleSlot(direction: number): void {
    const from = activeSlot < 0 ? (direction > 0 ? -1 : 0) : activeSlot;
    for (let offset = 1; offset <= QUICK_COUNT; offset++) {
      const i = (from + direction * offset + QUICK_COUNT * 2) % QUICK_COUNT;
      if (itemTool(slots[i]) || farmItemChoice(slots[i]) || slots[i]?.startsWith('outdoor:')) return void useSlot(i);
    }
  }
  function equip(tool: Tool): void {
    if (!game.canEquip(tool)) return void game.notice('상점에서 도구를 먼저 사 주세요.');
    if (game.modal === 'bag') closePanel();
    if (game.friendChat) toggleChat();
    game.farmSelection = null;
    game.cancelOutdoor();
    game.equip(tool);
    focusCanvas();
    drawSlots();
  }

  function drawBagArt(): void {
    cartPreview(document.querySelector<HTMLCanvasElement>('#bagCart canvas')!);
    if (game.ownsPet && !game.bagGrid) petPreview(document.querySelector<HTMLCanvasElement>('#bagChameleon canvas')!);
    for (const button of toolButtons) {
      const canvas = button.querySelector('canvas');
      if (canvas && button.dataset.tool) painter.itemPreview(canvas, button.dataset.tool);
      if (button.dataset.tool === 'axe' || button.dataset.tool === 'pickaxe') {
        const art = button.querySelector<HTMLElement>('.resource-tool-art');
        if (art && !art.hasChildNodes()) art.innerHTML = toolArt(button.dataset.tool);
      }
    }
  }

  function drawStyle(): void {
    const draft = game.draft;
    if (!draft) return;
    painter.portrait(canvasEl('portrait'), draft.kind, draft.accessory, draft.color);
    painter.housePreview(canvasEl('housePreview'), game.slot, draft.roof, draft.decor, game.homeStyleAt(game.slot));
  }

  let catchSignature = '';
  // The dex is a wall of badges: a caught species shows its fish, the rest stay as dim outlines.
  const WATER_RING = { river: '#6aa6c8', pond: '#79b27a', sea: '#4c8fa0' } as const;
  function drawDex(): void {
    const { catches } = game.state;
    const wall = el('dexBadges');
    wall.replaceChildren();
    for (const id of FISH_IDS) {
      const species = FISH[id];
      const got = (catches[id] ?? 0) > 0;
      const ring = WATER_RING[species.water as keyof typeof WATER_RING] ?? '#c6ad8b';
      const badge = document.createElement('span');
      badge.className = 'dex-badge';
      badge.setAttribute('role', 'listitem');
      badge.dataset.got = String(got);
      badge.setAttribute('aria-label', got ? `${species.name}, ${catches[id]}마리` : '아직 못 잡은 물고기');
      badge.title = got ? species.name : '?';
      const s = species.size;
      badge.innerHTML = got
        ? `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#fff8e7" stroke="${ring}" stroke-width="3"/><g transform="translate(24 24) scale(${s}) translate(-24 -24)"><path d="M33 24 42 17v14z" fill="${species.color}"/><ellipse cx="22" cy="24" rx="13" ry="8" fill="${species.color}"/><path d="M20 17c3 4 3 10 0 14" fill="none" stroke="${species.accent}" stroke-width="2.6" stroke-linecap="round"/><circle cx="14.5" cy="22" r="1.7" fill="#3a2a1c"/></g></svg>`
        : `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#e9dfc8" stroke="#cdbf9f" stroke-width="3" stroke-dasharray="4 4"/><g opacity=".45"><path d="M33 24 42 17v14z" fill="#b9ab8c"/><ellipse cx="22" cy="24" rx="13" ry="8" fill="#b9ab8c"/></g></svg>`;
      wall.append(badge);
    }
  }
  drawDex();
  buttonEl('tileDex').onclick = () => {
    drawDex();
    openPanel('dex');
  };
  buttonEl('farmCancel').onclick = () => {
    game.farmSelection = null;
    focusCanvas();
  };
  function drawBag(): void {
    const { pocket, harvest, fruit, fish } = game.state;
    el('bagStone').parentElement!.hidden = pocket.stone === 0;
    el('bagWood').parentElement!.hidden = pocket.wood === 0;
    const cart = buttonEl('bagCart');
    cart.hidden = !game.ownsCart;
    cart.setAttribute('aria-pressed', String(game.riding));
    const pet = buttonEl('bagChameleon');
    pet.hidden = !game.ownsPet;
    pet.setAttribute('aria-pressed', String(game.petShown));
    for (const tool of ['axe', 'pickaxe'] as const) {
      const button = document.querySelector<HTMLButtonElement>(`.bag-legacy [data-tool="${tool}"]`);
      if (button) button.hidden = !game.canEquip(tool);
    }
    for (const [id, count] of Object.entries({
      bagSaplings: pocket.saplings,
      bagBenches: pocket.benches,
      bagMats: pocket.mats,
      bagFlowers: pocket.flowers,
      bagFences: pocket.fences,
      bagLanterns: pocket.lanterns,
      bagMailboxes: pocket.mailboxes,
      bagSeeds: pocket.seeds,
      bagCrops: harvest,
      bagFruit: fruit,
      bagFish: fish,
      bagWood: pocket.wood,
      bagStone: pocket.stone,
    })) {
      const value = el(id);
      if (value.textContent !== String(count)) value.textContent = String(count);
    }
    const { catches } = game.state;
    const latest = game.latestCatch;
    const signature = JSON.stringify([fish, latest, ...FISH_IDS.map((id) => catches[id])]);
    if (signature !== catchSignature) {
      catchSignature = signature;
      const entries = FISH_IDS.filter((id) => (catches[id] ?? 0) > 0);
      if (latest && entries.includes(latest)) {
        entries.splice(entries.indexOf(latest), 1);
        entries.unshift(latest);
      }
      el('fishingJournalTip').textContent =
        latest && entries.includes(latest)
          ? `최근에 잡은 물고기: ${FISH[latest].name}`
          : fish
            ? '물가, 날씨, 시간에 따라 다른 물고기가 나타나요.'
            : '아직 잡은 물고기가 없어요. 낚싯대를 들고 물가에 가 보세요.';
      el('fishingJournalCount').textContent = `${entries.length} / ${FISH_IDS.length}종`;
      const list = el('fishingCatches');
      list.replaceChildren();
      const add = (label: string, count: number, color?: string) => {
        const row = document.createElement('li');
        const dot = document.createElement('i');
        dot.style.backgroundColor = color ?? '#c6ad8b';
        dot.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.textContent = label;
        const qty = document.createElement('b');
        qty.textContent = `${count}마리`;
        row.append(dot, text, qty);
        list.append(row);
      };
      for (const id of entries) {
        const species = FISH[id];
        add(`${species.name} · ${waterLabels[species.water]}`, catches[id] ?? 0, species.color);
      }
      const old = fish - entries.reduce((sum, id) => sum + (catches[id] ?? 0), 0);
      if (old > 0) add('예전에 잡은 물고기', old);
      drawDex();
    }

    drawSlots();
  }

  function drawOutdoorLift(): void {
    buttonEl('outdoorLift').hidden = !Object.values(game.state.ground.outdoor ?? {}).some(
      (item) => item.ownerId === String(game.slot),
    );
  }

  buttonEl('outdoorLift').onclick = () => {
    closePanel();
    game.chooseOutdoor(null);
    drawOutdoorControls();
  };
  function drawOutdoorControls(): void {
    const mode = game.outdoorMode;
    const panel = el('outdoorControls');
    panel.hidden = !mode || game.indoors || game.modal !== null || game.arriving || game.friendChat;
    if (!mode || panel.hidden) return;
    const target = game.outdoorTarget();
    const text = game.outdoorFeedback(target);
    const name = el('outdoorCurrent');
    name.textContent = target?.name ?? '마을 배치';
    const hint = el('outdoorHint');
    const heading = ['북쪽', '동쪽', '남쪽', '서쪽'][mode.rotation];
    const label = text || (mode.id ? `${heading} · 놓을 수 있어요.` : '가방에 다시 넣을 수 있어요.');
    if (hint.textContent !== label) hint.textContent = label;
    buttonEl('outdoorRotate').hidden = !mode.id;
    const confirm = buttonEl('outdoorConfirm');
    confirm.textContent = mode.id ? '놓기' : '거두기';
    confirm.disabled = !!text;
  }
  buttonEl('outdoorCancel').onclick = () => {
    game.cancelOutdoor();
    drawOutdoorControls();
    focusCanvas();
  };
  buttonEl('outdoorRotate').onclick = () => {
    game.rotateOutdoor();
    drawOutdoorControls();
  };
  buttonEl('outdoorConfirm').onclick = () => {
    game.commitOutdoor();
    drawOutdoorControls();
    focusCanvas();
  };

  const shopSection = selectEl('outdoorShop');
  for (const [id, name] of [['general', '기본 물건'], ...OUTDOOR_GROUPS] as const) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    shopSection.append(option);
  }
  shopSection.onchange = () => drawShop();

  // Shop shelves: rebuilt when coins or stock change, so a purchase updates prices and counts in place.
  let shopSignature = '';
  function drawShop(): void {
    const { coins, pocket, bought, potted } = game.state;
    const now = game.worldNow();
    const signature = JSON.stringify([coins, pocket, bought, potted, game.gearMode, islandDay(now), shopSection.value]);
    el('shopCoins').textContent = String(coins);
    if (signature === shopSignature) return;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.buy;
    shopSignature = signature;
    el('shopItems').replaceChildren(
      ...shopItems(game.gearMode, now)
        .filter((item) =>
          item.outdoorId ? outdoorSpec(item.outdoorId)?.group === shopSection.value : shopSection.value === 'general',
        )
        .map((item) => {
          const li = document.createElement('li');
          let art: HTMLElement;
          if (item.tool) {
            art = document.createElement('span');
            art.className = 'shop-tool-art';
            art.innerHTML = toolArt(item.tool);
          } else {
            const c = document.createElement('canvas');
            c.width = 128;
            c.height = 84;
            c.setAttribute('aria-hidden', 'true');
            if (item.id === 'cart') cartPreview(c);
            else if (item.id === 'chameleon') petPreview(c);
            else if (item.outdoorId) painter.itemPreview(c, item.id);
            else if (item.farmItem) drawFarmShopIcon(c, item.farmItem);
            else if (item.art) painter.itemPreview(c, item.art);
            else if (game.gearMode) painter.itemPreview(c, item.id === 'pot' ? 'planter' : item.id);
            else drawShopIcon(c, item.id);
            art = c;
          }
          const name = document.createElement('strong');
          name.textContent = item.qty > 1 ? `${item.name} ×${item.qty}` : item.name;
          const note = document.createElement('span');
          const have = shopOwned(item, pocket, bought, potted);
          note.textContent = item.note;
          const owned = document.createElement('b');
          owned.textContent = `×${have}`;
          owned.title = `가진 것 ${have}`;
          const buy = document.createElement('button');
          buy.type = 'button';
          buy.dataset.buy = item.id;
          const soldOut = item.pocket === 'pot' ? bought || potted : (!!item.tool || !!item.once) && have > 0;
          buy.disabled = soldOut || coins < item.price;
          buy.textContent = soldOut ? '샀어요' : `${item.price}코인`;
          buy.setAttribute('aria-label', `${item.name} ${item.price}코인에 사기`);
          buy.onclick = () => game.buy(item.id);
          li.append(owned, art, name, note, buy);
          return li;
        }),
    );
    if (focused) document.querySelector<HTMLElement>(`[data-buy="${focused}"]`)?.focus({ preventScroll: true });
  }

  let rosterSignature = '';
  function drawResidents(): void {
    const peers = new Map([...game.peers.values()].map((peer) => [peer.slot, peer]));
    const roster = (game.worldState?.homes ?? []).map((home) => {
      const mine = game.slot === home.slot;
      const peer = peers.get(home.slot);
      const status =
        game.netStatus !== 'online'
          ? '접속 확인 중'
          : mine
            ? game.indoors
              ? '집에서 일하는 중'
              : '접속 중'
            : peer
              ? peer.busy
                ? '집에서 일하는 중'
                : '접속 중'
              : '오프라인';
      return { name: mine ? `${home.name} (나)` : home.name, status };
    });
    const signature = JSON.stringify(roster);
    if (signature === rosterSignature) return;
    rosterSignature = signature;
    el('residentList').replaceChildren(
      ...roster.map(({ name, status }) => {
        const li = document.createElement('li');
        const label = document.createElement('strong');
        const detail = document.createElement('span');
        label.textContent = name;
        detail.textContent = status;
        li.append(label, detail);
        return li;
      }),
    );
    el('residentCapacity').textContent = `${roster.length}/${MAX_PLAYERS}`;
  }

  function drawLog(): void {
    const log = el('log');
    log.replaceChildren();
    const lines = game.owner ? game.roomMessages : game.state.messages.map((m) => ({ name: m.who, text: m.text }));
    if (!lines.length) {
      const empty = document.createElement('p');
      empty.className = 'chat-empty';
      empty.textContent = '아직 나눈 대화가 없어요.';
      log.append(empty);
    }
    for (const m of lines) {
      const p = document.createElement('p');
      const name = document.createElement('strong');
      const text = document.createElement('span');
      name.textContent = m.name || '덱코';
      text.textContent = m.text;
      p.append(name, text);
      log.append(p);
    }
    log.scrollTop = log.scrollHeight;
  }

  function closePanel(): void {
    finishDrag();
    moving = -1;
    input.clear();
    if (game.modal === 'mail') mail.close();
    game.modal = null;
    game.draft = null;
    backToMenu = false;
    drawer.close();
    focusCanvas();
  }

  function drawPasskey(): void {
    const button = buttonEl('registerPasskey');
    const online = !!game.owner;
    const supported = canUsePasskeys();
    const saved = game.onlineSelf?.hasPasskey;
    el('profilePasskey').hidden = __BUILD_TARGET__ === 'solo';
    buttonEl('copyProfileInvite').hidden = !online || (!saved && !game.accountAvailable);
    const google = buttonEl('profileGoogle');
    google.hidden = !online || !game.accountAvailable || game.accountLinked;
    google.textContent = game.accountSignedIn ? 'Google 계정에 연결' : 'Google로 로그인';
    google.disabled = game.netStatus !== 'online';
    button.hidden = !online || !supported || game.accountAvailable;
    button.disabled = passkeyPending || game.netStatus !== 'online';
    button.textContent = saved ? '패스키 바꾸기' : '패스키 등록';
    el('passkeyHelp').textContent = !online
      ? '다른 기기에서 이어 하기는 공유 마을에서만 할 수 있어요. 혼자 즐긴 마을은 이 브라우저에 저장돼요.'
      : game.accountAvailable
        ? game.accountLinked
          ? '다른 기기에서 같은 Google 계정으로 로그인하면 내 월드에서 바로 열 수 있어요.'
          : '이 집과 가방 그대로, 다른 기기에서도 이어갈 수 있어요.'
        : !supported
          ? '패스키를 지원하는 브라우저에서 보안 연결(HTTPS)로 열어 주세요.'
          : saved
            ? '다른 기기에서 이 마을의 초대 링크를 열면 패스키로 이어 할 수 있어요. 새 패스키를 등록하면 이전 패스키는 쓸 수 없어요.'
            : '패스키를 등록하면 다른 기기에서도 이 마을의 집과 가방을 이어 쓸 수 있어요.';
  }

  function setPasskeyStatus(message: string, pending: boolean): void {
    clearTimeout(passkeyWait);
    passkeyPending = pending;
    el('passkeyStatus').textContent = message;
    if (game.modal === 'profile') drawPasskey();
  }

  function openPanel(name: ModalName): void {
    if (__IOS_SOLO__ && (name === 'share' || name === 'residents' || name === 'harbor' || name === 'mail')) return;
    input.clear();
    game.cancelOutdoor();
    game.cancelFishing();
    if (name !== 'bag') game.farmSelection = null;
    game.route = [];
    game.target = null;
    if (game.friendChat) toggleChat();
    backToMenu = name !== 'menu' && (backToMenu || game.modal === 'menu');
    game.modal = name;
    const title = {
      map: '섬 지도',
      bag: '보관함',
      apps: '메뉴얼',
      dex: '도감',
      profile: '내 덱코',
      style: '내 덱코',
      residents: '마을 주민',
      share: '마을 공유',
      forecast: '마을 일주일 날씨',
      harbor: '다른 마을로 가기',
      shop: '상점',
      mail: el('letterTitle').textContent || '우체통',
    };
    drawer.setAttribute('aria-label', name in title ? title[name as keyof typeof title] : '마을 메뉴');
    buttonEl('menuBack').hidden = !backToMenu;
    for (const p of document.querySelectorAll<HTMLElement>('[data-panel]')) p.hidden = p.dataset.panel !== name;
    el('deckoPanelHeading').hidden = name !== 'profile' && name !== 'style';
    buttonEl('deckoIdentityTab').setAttribute('aria-pressed', String(name === 'profile'));
    buttonEl('deckoStyleTab').setAttribute('aria-pressed', String(name === 'style'));
    if (name === 'bag') {
      drawBagArt();
      drawBag();
      drawOutdoorLift();
    }
    if (name === 'map') paintMap(canvasEl('fullMap'), game, true);
    if (name === 'shop') {
      shopSignature = '';
      drawShop();
    }
    if (name === 'harbor') {
      inputEl('harborCode').value = '';
      inputEl('harborCode').removeAttribute('aria-invalid');
      el('harborStatus').textContent = '';
      const visits = game.library
        .entries()
        .filter((entry) => entry.mode === 'shared' && entry.id !== game.activeRoom)
        .slice(0, 8);
      el('harborEmpty').hidden = visits.length > 0;
      el('harborVisits').replaceChildren(
        ...visits.map((entry) => {
          const item = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'world-row';
          button.textContent = entry.title;
          button.onclick = () => travelTo(entry.id);
          item.append(button);
          return item;
        }),
      );
    }
    if (name === 'forecast') {
      const weatherSetting = game.owner ? 'auto' : game.state.weather;
      const now = game.worldNow();
      const sky = resolveSky(now);
      const { year, season, day, hour, minute } = sky.calendar;
      const at = `${year}년 차 ${SEASON_NAMES[season]} ${day}일 · ${TIME_NAMES[sky.time]} ${twoDigits(hour)}:${twoDigits(minute)}`;
      el('forecastNote').textContent = weatherSetting === 'auto' ? at : `${at} (날씨 미리보기)`;
      const list = el('forecastDays');
      list.replaceChildren();
      for (const [i, day] of forecast(now, weatherSetting).entries()) {
        const item = document.createElement('li');
        item.className = i === 0 ? 'today' : '';
        const when = document.createElement('span');
        when.className = 'fc-when';
        const name = document.createElement('b');
        name.textContent = i === 0 ? '오늘' : i === 1 ? '내일' : `+${i}일`;
        const date = document.createElement('small');
        date.textContent = `${SEASON_NAMES[day.calendar.season]} ${day.calendar.day}일`;
        when.append(name, date);
        const icon = document.createElement('span');
        icon.className = 'wx fc-icon';
        icon.dataset.wx = day.weather;
        icon.setAttribute('aria-hidden', 'true');
        const weather = document.createElement('strong');
        weather.textContent = WEATHER_LABEL[day.weather]!;
        item.append(when, icon, weather);
        list.append(item);
      }
    }
    if (name === 'style') {
      game.draft = {
        kind: game.state.kind,
        color: avatarColor(game.state.color, game.state.kind),
        accessory: game.state.accessory,
        roof: game.state.roof,
        decor: game.state.decor,
      };
      for (const k of ['kind', 'accessory', 'roof', 'decor'] as const) selectEl(k).value = game.draft[k];
      dye.reset(game.draft.color);
      drawStyle();
    }
    if (name === 'profile') {
      inputEl('profileName').value = game.state.name;
      el('rename-status').textContent = '';
      if (!passkeyPending) el('passkeyStatus').textContent = '';
      el('profileGoogleStatus').textContent = '';
      inputEl('profileInvite').hidden = true;
      drawPasskey();
    }
    closeAsk();
    if (name === 'menu') buttonEl('currentWorld').textContent = game.worldTitle || '마을 메뉴';
    if (name === 'residents') drawResidents();
    if (name === 'share') {
      inputEl('visibleInvite').hidden = true;
      inputEl('visibleInvite').value = '';
      el('inviteStatus').textContent = '';
      drawShare();
    }
    if (name === 'settings') {
      for (const k of ['weather', 'time', 'season'] as const) {
        const input = selectEl(`set-${k}`);
        input.value = game.owner ? 'auto' : game.state[k];
        input.disabled = !!game.owner;
      }
      el('season-hint').textContent = game.owner
        ? '함께 사는 마을에서는 모두 같은 하늘을 바라봐요.'
        : '혼자 하는 마을에서 화면만 미리 볼 수 있어요.';
      inputEl('lowMotion').checked = game.state.lowMotion;
      el('cameraRangeRow').hidden = !game.gearMode;
      selectEl('cameraRange').value = game.state.cameraRange;
    }
    if (!drawer.open) drawer.showModal();
    buttonEl('closeModal').focus();
  }

  function syncUnread(): void {
    if (displayedUnread === game.queued) return;
    displayedUnread = game.queued;
    const unread = el('unread');
    unread.hidden = displayedUnread === 0;
    unread.textContent = displayedUnread > 99 ? '99+' : String(displayedUnread);
    if (displayedUnread) chatToggle.setAttribute('aria-label', `채팅, 읽지 않은 메시지 ${displayedUnread}개`);
    else chatToggle.removeAttribute('aria-label');
  }

  function fitChat(): void {
    const viewport = window.visualViewport;
    // The keyboard can shrink the visible area without changing the game's layout viewport.
    if (game.friendChat && viewport?.scale === 1) {
      chat.style.setProperty('--chat-viewport-height', `${viewport.height}px`);
    } else chat.style.removeProperty('--chat-viewport-height');
  }

  function syncChat(compose = false): void {
    const hidden = !game.friendChat;
    if (chat.hidden === hidden) return;
    chat.hidden = hidden;
    chatToggle.setAttribute('aria-expanded', String(game.friendChat));
    el('chatStatus').textContent = '';
    syncUnread();
    fitChat();
    if (game.friendChat) {
      input.clear();
      game.route = [];
      game.target = null;
      drawLog();
      (compose ? chatInput : buttonEl('chatClose')).focus({ preventScroll: true });
    } else {
      game.composing = false;
      focusCanvas();
    }
  }

  async function walk(): Promise<void> {
    const kind = game.state.kind;
    const image = petImage(painter, kind, game.state.accessory, avatarColor(game.state.color, kind));
    if (await startWalk(image, game.state.name || '덱코')) {
      game.beginWalk();
      walkingSince = Date.now();
    } else game.notice('산책은 데스크톱 앱에서 할 수 있어요.');
  }

  // The app window is hidden during a walk and shown again when the Decko comes home.
  let walkingSince = 0;
  const comeHome = (): void => {
    if (!walkingSince || Date.now() - walkingSince < 3000) return;
    walkingSince = 0;
    game.endWalk();
  };

  const act = (): void => {
    // In the app window the house is home: the exit button is a walk on the real desktop instead.
    if (APP_MODE && game.indoors) return void walk();
    if (!game.indoors && !game.modal && !game.friendChat && game.tool === 'hand' && game.near() === 'harbor') {
      game.harborAction?.();
      return;
    }
    const wasIndoors = game.indoors;
    game.act();
    syncChat();
    if (wasIndoors) focusCanvas();
  };
  function toggleChat(compose = false): void {
    game.toggleChat();
    syncChat(compose);
  }
  const openChat = (): void => {
    if (game.friendChat) chatInput.focus({ preventScroll: true });
    else toggleChat(true);
  };

  function leavePlay(): void {
    if (game.climb) game.leaveClimb();
    else game.leaveHut();
    focusCanvas();
  }
  /** The cart is ridden from its quick slot, the legacy bag button or B; play goes back to the world. */
  function toggleCart(): void {
    if (game.modal === 'bag') closePanel();
    if (game.friendChat) toggleChat();
    game.toggleCart();
    if (game.riding) activeSlot = -1;
    focusCanvas();
    drawSlots();
  }
  /** The chameleon hops on or off from its quick slot or bag cell; play goes back to the world. */
  function togglePet(): void {
    if (game.modal === 'bag') closePanel();
    game.togglePet();
    focusCanvas();
    drawSlots();
  }
  input = new Input(game, {
    act,
    equip,
    useSlot,
    cycleSlot,
    openPanel,
    closePanel,
    toggleChat,
    openChat,
    toggleCart,
    leavePlay,
  });
  window.visualViewport?.addEventListener('resize', fitChat);
  drawer.addEventListener('cancel', (e) => {
    e.preventDefault();
    closePanel();
  });
  const mail = villageMail(game, () => openPanel('mail'));
  game.mailAction = (slot, dropbox) => {
    if (!game.indoors && !game.arriving && !game.modal && !game.friendChat) mail.open(slot, dropbox);
  };
  const hooks: NetHooks = {
    mail: mail.receive,
    drawLog,
    closePanel: () => {
      if (drawer.open) closePanel();
    },
    profileChanged: (message, ok) => {
      if (APP_MODE && !el('appSettingsPanel').hidden) {
        if (ok) inputEl('appName').value = game.state.name;
        el('appRenameStatus').textContent = message;
      }
      if (game.modal !== 'profile') return;
      if (ok) inputEl('profileName').value = game.state.name;
      el('rename-status').textContent = message;
    },
    passkeyStatus: setPasskeyStatus,
    accountStatus: (message) => {
      el('profileGoogleStatus').textContent = message;
      if (game.modal === 'profile') drawPasskey();
    },
  };
  const start = arrival(game, painter, enterWorld, hooks, () => {
    openPanel('profile');
    if (!game.accountLinked) {
      el('profileGoogleStatus').textContent = '이 주민을 연결할 Google 계정이 맞다면 아래에서 확인해 주세요.';
      buttonEl('profileGoogle').focus();
    }
  });
  void watchAppInvites((room) => {
    if (game.owner || game.soloId) {
      if (room === game.activeRoom || game.indoors) {
        game.notice(
          room === game.activeRoom ? '지금 머물고 있는 마을이에요.' : '집 밖에서 초대 링크를 다시 열어 주세요.',
        );
        return;
      }
      openPanel('harbor');
      inputEl('harborCode').value = room;
    } else start.offerInvite(room);
  }).catch(() => {});

  function travelTo(room: string): void {
    if (__IOS_SOLO__) return;
    if (room === game.activeRoom) {
      el('harborStatus').textContent = '지금 머물고 있는 마을이에요.';
      return;
    }
    closePanel();
    leaveWorld(game);
    setPasskeyStatus('', false);
    chatInput.value = '';
    drawLog();
    start.visit(room);
  }
  game.shopAction = () => {
    if (game.indoors || game.modal || game.arriving || game.friendChat) return;
    openPanel('shop');
  };
  game.harborAction = () => {
    if (game.indoors || game.modal || game.arriving || game.friendChat) return;
    if (__BUILD_TARGET__ === 'solo') game.notice('이 파일에서는 다른 마을에 갈 수 없어요.');
    else openPanel('harbor');
  };
  el('harborInvite').addEventListener('submit', (event) => {
    event.preventDefault();
    const room = inviteCode(inputEl('harborCode').value);
    if (!room) {
      inputEl('harborCode').setAttribute('aria-invalid', 'true');
      el('harborStatus').textContent = '초대 링크나 마을 코드를 확인해 주세요.';
      inputEl('harborCode').focus();
      return;
    }
    travelTo(room);
  });

  // ---- actions ----
  buttonEl('bagCart').onclick = toggleCart;
  buttonEl('hutLeave').onclick = leavePlay;
  buttonEl('climbLeave').onclick = leavePlay;
  // Dami's speech bubble: its buttons answer, and play always goes back to the world.
  buttonEl('climbStart').onclick = () => {
    game.enterClimb();
    focusCanvas();
  };
  buttonEl('climbRules').onclick = () => {
    game.squirrelTalk = 'rules';
    focusCanvas();
  };
  buttonEl('climbLater').onclick = () => {
    game.squirrelTalk = null;
    focusCanvas();
  };
  // The touch jump button is held like a key; it never takes focus away from the world.
  const jump = buttonEl('climbJump');
  jump.onpointerdown = (e) => {
    e.preventDefault();
    jump.setPointerCapture(e.pointerId);
    input.touchJump = true;
  };
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    jump.addEventListener(end, () => {
      input.touchJump = false;
    });
  jump.oncontextmenu = (e) => e.preventDefault();
  buttonEl('bagChameleon').onclick = bagPetAction.onclick = togglePet;
  buttonEl('wave').onclick = () => {
    if (!game.owner || game.indoors || Date.now() - game.lastWave < 1200) return;
    if (game.locationAction('wave')) {
      game.lastWave = Date.now();
      game.waveEnds = game.t + 2;
      game.sound.beep(490, 0.06);
    }
  };
  for (const b of dockButtons)
    b.addEventListener('click', () => {
      closePanel();
      game.go(game.places[b.dataset.go!]!);
    });
  for (const b of toolButtons) b.addEventListener('click', () => equip(b.dataset.tool as Tool));
  buttonEl('islandBagButton').onclick = buttonEl('bagButton').onclick = () => openPanel('bag');
  buttonEl('dockBag').onclick = () => openPanel('bag');
  buttonEl('dockMap').onclick = () => openPanel('map');
  buttonEl('dockApps').onclick = () => openPanel('apps');
  // The tool shortcut opens a small pick of the four real tools; picking the active one again puts it away.
  const TOOLS: [Tool, string, string][] = [
    ['axe', '도끼', '<path d="M14.5 4.5 6 20M10.5 8.5c3-2.6 7-2.4 9 .8-3.2 1.6-6.6 1.2-9-.8z"/>'],
    ['pickaxe', '곡괭이', '<path d="M12 7 6 20M4 10c4-5.5 12-5.5 16 0"/>'],
    ['hoe', '괭이', '<path d="M17 4 6 20M14 6l6 4-3 3-5-4"/>'],
    ['rod', '낚싯대', '<path d="M4 20C8 11 13 7 20 5v10a2 2 0 0 1-4 0m-9 1 2 2"/>'],
  ];
  const pick = el('toolPick');
  const dockTools = buttonEl('dockTools');
  const dockToolsArt = dockTools.innerHTML;
  const syncDockTool = (): void => {
    const current = TOOLS.find(([tool]) => tool === game.tool);
    const art = current ? `<svg viewBox="0 0 24 24" aria-hidden="true">${current[2]}</svg>` : dockToolsArt;
    if (dockTools.dataset.art !== (current?.[0] ?? '')) {
      dockTools.innerHTML = art;
      dockTools.dataset.art = current?.[0] ?? '';
    }
    dockTools.setAttribute('aria-label', current ? `도구함 (${current[1]})` : '도구함');
    dockTools.setAttribute('aria-pressed', String(!!current));
  };
  const closePick = (): void => {
    pick.hidden = true;
    dockTools.setAttribute('aria-expanded', 'false');
  };
  for (const [tool, name, glyph] of TOOLS) {
    const option = document.createElement('button');
    option.type = 'button';
    option.dataset.pickTool = tool;
    option.setAttribute('aria-label', name);
    option.title = name;
    option.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph}</svg>`;
    option.onclick = () => {
      equip(game.tool === tool ? 'hand' : tool);
      closePick();
      syncDockTool();
    };
    pick.append(option);
  }
  dockTools.onclick = () => {
    pick.hidden = !pick.hidden;
    dockTools.setAttribute('aria-expanded', String(!pick.hidden));
    for (const option of pick.querySelectorAll<HTMLButtonElement>('[data-pick-tool]'))
      option.setAttribute('aria-pressed', String(option.dataset.pickTool === game.tool));
  };
  document.addEventListener('pointerdown', (event) => {
    if (
      !pick.hidden &&
      event.target instanceof Node &&
      !pick.contains(event.target) &&
      !dockTools.contains(event.target)
    )
      closePick();
  });
  syncDockTool();
  buttonEl('tileCamera').onclick = () => {
    closePanel();
    // Wait for the drawer to close and the next frame to be drawn, then keep what is on screen.
    setTimeout(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#field canvas');
      if (!canvas) return;
      requestAnimationFrame(() => {
        const link = document.createElement('a');
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        link.download = `deckoland-${stamp}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        game.notice('사진을 찍었어요.');
      });
    }, 250);
  };
  buttonEl('forecastButton').onclick = () => openPanel('forecast');
  buttonEl('mapButton').onclick = () => openPanel('map');
  canvasEl('fullMap').onclick = (e) => {
    const goal = mapClick(canvasEl('fullMap'), e);
    if (!game.isClear(goal.x, goal.y)) return;
    closePanel();
    game.go(goal);
  };
  buttonEl('menuToggle').onclick = () => openPanel('menu');
  buttonEl('menuBack').onclick = () => openPanel('menu');
  if (APP_MODE) {
    // The walk has no visible button: the Decko is dragged out of the house window. The hidden button stays for screen readers.
    buttonEl('focus').setAttribute('aria-label', '산책가기');
    game.walkOut = () => void walk();
    const village = buttonEl('app-village');
    village.hidden = false;
    village.innerHTML = VILLAGE_ICON;
    village.setAttribute('aria-label', '마을 둘러보기');
    village.title = '마을 둘러보기';
    village.onclick = () => {
      if (!game.indoors) return;
      el('stage').classList.add('app-excursion');
      game.act();
      syncChat();
      focusCanvas();
    };
  }
  buttonEl('focus').onclick = act;
  buttonEl('go').onclick = act;
  const elevationJump = document.createElement('button');
  elevationJump.type = 'button';
  elevationJump.className = 'world-chip primary-action';
  elevationJump.textContent = '뛰어넘기';
  elevationJump.setAttribute('aria-keyshortcuts', 'Space');
  elevationJump.hidden = true;
  elevationJump.onclick = () => {
    focusCanvas();
    game.jump();
  };
  buttonEl('go').before(elevationJump);
  // App window: the action button floats next to the thing it acts on (the house, a bed, a stall) instead of sitting in a corner.
  const actions = buttonEl('go').parentElement!;
  function placeActionBubble(
    landIndex: number | undefined,
    farmIndex: number | undefined,
    nearPlace: string | null,
  ): void {
    if (!game.screenOf || (buttonEl('go').hidden && elevationJump.hidden))
      return void actions.removeAttribute('data-floating');
    let target: Point | undefined;
    const cell = landIndex ?? farmIndex;
    if (cell !== undefined && cell >= 0) target = cellCenter(cell);
    else if (nearPlace && game.places[nearPlace]) target = game.places[nearPlace];
    target ??= game.p;
    const at = game.screenOf({ x: target.x, y: target.y - 62 });
    const stage = el('stage').getBoundingClientRect();
    const x = Math.min(stage.right - 70, Math.max(stage.left + 70, at.x));
    const y = Math.min(stage.bottom - 150, Math.max(stage.top + 110, at.y));
    actions.dataset.floating = '';
    actions.style.left = `${Math.round(x)}px`;
    actions.style.top = `${Math.round(y)}px`;
  }
  buttonEl('deckoIdentityTab').onclick = () => {
    if (game.modal !== 'profile') openPanel('profile');
    buttonEl('deckoIdentityTab').focus();
  };
  buttonEl('deckoStyleTab').onclick = () => {
    if (game.modal !== 'style') openPanel('style');
    buttonEl('deckoStyleTab').focus();
  };
  buttonEl('settings').onclick = () => openPanel('settings');
  buttonEl('residents').onclick = () => openPanel('residents');
  buttonEl('villageShare').onclick = buttonEl('shareFromResidents').onclick = () => openPanel('share');
  buttonEl('worldSelect').onclick = () => {
    closePanel();
    leaveWorld(game);
    setPasskeyStatus('', false);
    chatInput.value = '';
    drawLog();
    start.show();
  };
  // Other villages are reached from the village itself, never from inside the house.
  if (APP_MODE) buttonEl('worldSelect').textContent = '다른 마을 가기';
  buttonEl('closeModal').onclick = closePanel;
  chatToggle.onclick = () => toggleChat(true);
  buttonEl('chatClose').onclick = () => toggleChat();

  for (const k of ['kind', 'accessory', 'roof', 'decor'] as const) {
    selectEl(k).onchange = () => {
      if (!game.draft) return;
      game.draft[k] = selectEl(k).value;
      drawStyle();
    };
  }
  buttonEl('saveStyle').onclick = () => {
    if (!game.draft) return;
    if (game.owner) {
      game.locationAction('style', { ...game.draft });
      return;
    }
    Object.assign(game.state, game.draft);
    game.save();
    closePanel();
    game.notice('덱코와 집 외관을 꾸몄어요.');
  };
  buttonEl('myDecko').onclick = () => openPanel('profile');
  // The village name in the menu is a button: solo villages rename in place, shared ones open the profile.
  const worldName = buttonEl('currentWorld');
  worldName.onclick = () => {
    if (game.netStatus !== 'solo' || !game.soloId) {
      openPanel('profile');
      inputEl('profileName').focus();
      return;
    }
    const soloId = game.soloId;
    const input = document.createElement('input');
    input.className = 'world-title-edit';
    input.maxLength = 24;
    input.value = game.worldTitle;
    input.setAttribute('aria-label', '마을 이름');
    let done = false;
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      const value = input.value.normalize('NFC').trim();
      if (save && value && value !== game.worldTitle) {
        game.worldTitle = value;
        game.library.remember({ mode: 'solo', id: soloId, title: value });
      }
      worldName.textContent = game.worldTitle || '마을 메뉴';
      worldName.hidden = false;
      input.remove();
    };
    input.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === 'Enter') finish(true);
      else if (event.key === 'Escape') {
        event.stopPropagation();
        finish(false);
      }
    };
    input.onblur = () => finish(true);
    worldName.hidden = true;
    worldName.after(input);
    input.focus();
    input.select();
  };
  const nameInput = inputEl('profileName');
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
  });
  el('renameForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = nameInput.value.normalize('NFC').trim();
    if (!name) {
      nameInput.setCustomValidity('이름을 입력해 주세요.');
      nameInput.reportValidity();
      return;
    }
    if (game.netStatus !== 'solo') {
      if (!game.locationAction('rename', { name }))
        el('rename-status').textContent = '지금은 저장할 수 없어요. 잠시 뒤 다시 시도해 주세요.';
      return;
    }
    game.state.name = name;
    game.save();
    el('rename-status').textContent = '이름을 바꿨어요.';
  });
  buttonEl('profileGoogle').onclick = () => {
    if (!game.owner || game.netStatus !== 'online') return;
    if (!game.accountSignedIn) {
      googleSignIn(game.activeRoom ?? '', true);
      return;
    }
    game.send({ type: 'google-link' });
    el('profileGoogleStatus').textContent = '이 마을을 저장하는 중…';
  };
  buttonEl('registerPasskey').onclick = () => {
    if (passkeyPending || !game.owner || game.socket?.readyState !== WebSocket.OPEN) return;
    setPasskeyStatus('패스키를 준비하고 있어요…', true);
    game.send({ type: 'passkey-start', mode: 'register' });
    passkeyWait = window.setTimeout(
      () => setPasskeyStatus('마을에서 응답이 없어요. 다시 시도해 주세요.', false),
      9_000,
    );
  };
  for (const k of ['weather', 'time', 'season'] as const) {
    selectEl(`set-${k}`).onchange = () => {
      if (game.owner) return;
      const value = selectEl(`set-${k}`).value;
      if (k === 'weather') game.state.weather = value as Profile['weather'];
      else if (k === 'time') game.state.time = value as Profile['time'];
      else if (validSeason(value)) game.state.season = value;
      game.saveView();
    };
  }
  selectEl('cameraRange').onchange = () => {
    game.state.cameraRange = selectEl('cameraRange').value === 'wide' ? 'wide' : 'near';
    game.saveView();
  };
  inputEl('lowMotion').onchange = () => {
    game.state.lowMotion = inputEl('lowMotion').checked;
    game.saveView();
  };
  buttonEl('sound').onclick = () => {
    try {
      const on = game.sound.toggle();
      buttonEl('sound').textContent = on ? '소리 켬' : '소리 끔';
      buttonEl('sound').setAttribute('aria-pressed', String(on));
    } catch {
      game.notice('이 브라우저에서는 효과음을 켤 수 없어요.');
    }
  };

  // ---- chat ----
  chatInput.addEventListener('compositionstart', () => (game.composing = true));
  chatInput.addEventListener('compositionend', () => (game.composing = false));
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.isComposing || game.composing || e.keyCode === 229 || e.repeat)) e.preventDefault();
  });
  el('chatForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = chatInput.value.trim();
    if (__IOS_SOLO__ || !text || !game.friendChat || game.composing || game.indoors) return;
    if (game.netStatus !== 'solo') {
      if (!game.owner || game.socket?.readyState !== 1) {
        el('chatStatus').textContent = '연결이 돌아오면 다시 보내 주세요.';
        return;
      }
      el('chatStatus').textContent = '';
      game.send({ type: 'chat', text });
    } else {
      game.state.messages.push({ who: '나', text });
      game.state.messages = game.state.messages.slice(-14);
      game.save();
      drawLog();
    }
    chatInput.value = '';
    chatInput.focus({ preventScroll: true });
  });

  // ---- shared space ----
  function drawShare(): void {
    const shared = !!game.owner && !!game.activeRoom;
    const village = el('shareVillageName');
    village.hidden = !shared;
    if (shared && village.textContent !== game.worldTitle) village.textContent = game.worldTitle;
    el('shareActions').hidden = !shared;
    const help = !shared
      ? __BUILD_TARGET__ === 'solo'
        ? '이 파일은 혼자 플레이하는 곳이에요. 함께 놀려면 덱코랜드 웹에서 공유 마을을 만들어 주세요.'
        : isIosApp
          ? '이 마을은 이 기기에만 저장돼 있어요. 친구를 초대하려면 새 공유 마을을 만들어 주세요.'
          : '이 마을은 이 브라우저에만 저장돼 있어요. 친구를 초대하려면 월드 목록에서 새 공유 마을을 만들어 주세요.'
      : game.homeSlots.length >= MAX_PLAYERS
        ? '지금은 주민 자리가 모두 찼어요. 이미 사는 주민은 이 링크로 다시 들어올 수 있어요.'
        : '친구가 초대 링크를 열면 우리 마을의 주민으로 함께 놀 수 있어요.';
    if (el('shareHelp').textContent !== help) el('shareHelp').textContent = help;
    buttonEl('systemShare').hidden = !isIosApp && typeof navigator.share !== 'function';
  }

  function showInviteLink(id: string, link: string): void {
    const field = inputEl(id);
    field.hidden = false;
    field.value = link;
    field.focus();
    field.select();
  }

  async function copyInvite(statusId: string, fallbackId: string): Promise<void> {
    if (!game.owner || !game.activeRoom) return;
    const link = inviteLink(game.activeRoom);
    try {
      await navigator.clipboard.writeText(link);
      el(statusId).textContent = '초대 링크를 복사했어요.';
    } catch {
      showInviteLink(fallbackId, link);
      el(statusId).textContent = '자동으로 복사하지 못했어요. 아래 주소를 직접 복사해 주세요.';
    }
  }
  buttonEl('systemShare').onclick = async () => {
    if (!game.owner || !game.activeRoom) return;
    try {
      const url = inviteLink(game.activeRoom);
      if (isIosApp) await shareFromApp(game.worldTitle, url);
      else await navigator.share({ title: game.worldTitle, url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        await copyInvite('inviteStatus', 'visibleInvite');
    }
  };
  buttonEl('copyInvite').onclick = () => void copyInvite('inviteStatus', 'visibleInvite');
  buttonEl('copyProfileInvite').onclick = () => void copyInvite('passkeyStatus', 'profileInvite');
  window.addEventListener('focus', () => {
    comeHome();
    if (game.owner) game.send({ type: 'sync' });
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) comeHome();
    if (!document.hidden && game.owner) game.send({ type: 'sync' });
    if (document.hidden) input.clear();
  });

  // ---- throttled readout ----
  function refresh(sky: Sky): void {
    start.ready();
    const jumpTarget = game.jumpTarget();
    elevationJump.hidden = jumpTarget === undefined;
    syncChat();
    const near = game.near();
    if (game.friendChat && game.netStatus === 'online' && el('chatStatus').textContent) {
      el('chatStatus').textContent = '';
    }
    el('wallet').textContent = String(game.state.coins);
    el('coinCount').textContent = String(game.state.coins);
    const district = game.p.y < 0 ? '북쪽 숲' : game.p.y > 970 ? '남쪽 해안' : game.p.x < 0 ? '과수원' : '강변';
    el('where').textContent = game.places[near ?? '']?.label ?? district;
    el('weatherLabel').textContent = WEATHER_LABEL[sky.weather] ?? '맑음';
    const wx =
      sky.weather === 'clear' && (sky.time === 'night' || sky.time === 'midnight' || sky.time === 'dawn')
        ? 'moon'
        : sky.weather;
    if (el('weatherIcon').dataset.wx !== wx) el('weatherIcon').dataset.wx = wx;
    el('clock').textContent = TIME_NAMES[sky.time];
    el('clock').title = `마을 시각 ${twoDigits(sky.calendar.hour)}:${twoDigits(sky.calendar.minute)}`;
    el('seasonLabel').textContent =
      sky.season === sky.calendar.season
        ? `${SEASON_NAMES[sky.calendar.season]} ${sky.calendar.day}일`
        : `${SEASON_NAMES[sky.season]} 미리보기`;
    const stage = el('stage');
    if (stage.dataset.time !== sky.time) stage.dataset.time = sky.time;
    if (stage.dataset.season !== sky.season) stage.dataset.season = sky.season;
    if (stage.dataset.weather !== sky.weather) stage.dataset.weather = sky.weather;

    const land = !game.indoors ? game.landHint() : null;
    const line = game.state.fishing;
    const now = game.worldNow();
    const phase = line && fishingPhase(line, now);
    const bite = phase === 'bite';
    const hook =
      game.tool !== 'rod'
        ? ''
        : line
          ? bite
            ? '입질! 낚아채기'
            : phase === 'gone'
              ? '낚싯줄 거두기'
              : phase === 'cast'
                ? '찌 던지는 중'
                : '찌가 잠기길 기다리기'
          : game.fishTarget()
            ? '낚싯대 던지기'
            : '';
    const mailbox = game.nearMailbox();
    const mailLabel = mailbox === game.slot ? (game.unreadLetters ? '새 편지 확인' : '우체통 열기') : '편지 남기기';
    const label =
      game.tool === 'rod'
        ? hook
        : game.outdoorSeat()
          ? '잠깐 쉬기'
          : mailbox !== null
            ? mailLabel
            : (land?.label ??
              (game.tool === 'hand' && !(__IOS_SOLO__ && (near === 'plaza' || near === 'harbor'))
                ? near === 'climb' && (game.squirrelTalk === 'ask' || game.squirrelTalk === 'rules')
                  ? '나무 오르기'
                  : ACTION_LABELS[near ?? '']
                : ''));
    const heldFarm = buttonEl('farmCancel');
    const held = game.farmSelection;
    const heldName = held?.crop ? `${CROPS[held.crop].name} 씨앗` : held?.op === 'water' ? '물뿌리개' : '스프링클러';
    heldFarm.hidden = !held || game.indoors || !!game.modal || game.friendChat;
    if (!heldFarm.hidden) {
      heldFarm.textContent = `${heldName} ×`;
      heldFarm.setAttribute('aria-label', `${heldName} 내려놓기`);
    }
    const farmAction = game.farmCanAct() ? game.farmActionAt() : null;
    const liveLabel = farmAction
      ? (
          {
            sow: '심기',
            water: '물 주기',
            reap: '수확하기',
            'place-sprinkler': '놓기',
            'lift-sprinkler': '거두기',
            discard: '밭 비우기',
          } as const
        )[farmAction.op]
      : held
        ? ''
        : label;
    el('actionLabel').textContent = liveLabel ?? '';
    el('actionKey').textContent = input.padConnected ? 'A' : 'E';
    buttonEl('go').classList.toggle('bite', !!bite);
    buttonEl('go').hidden = !liveLabel || game.indoors || game.friendChat || !!game.outdoorMode;
    drawOutdoorControls();
    if (APP_MODE) {
      if (buttonEl('go').hidden) placeActionBubble(jumpTarget, undefined, null);
      else placeActionBubble(land?.index, farmAction ? game.aimCell() : undefined, near);
    }
    el('equipped').textContent = TOOL_LABEL[game.tool];
    drawSlots();
    for (const b of toolButtons) b.setAttribute('aria-pressed', String(b.dataset.tool === game.tool));
    paintMap(canvasEl('miniMap'), game, false);
    if (game.modal === 'map') paintMap(canvasEl('fullMap'), game, true);
    if (game.modal === 'bag') {
      drawBag();
      drawOutdoorLift();
    }
    syncDockTool();
    if (game.modal === 'shop') drawShop();

    buttonEl('wave').hidden =
      !game.owner ||
      game.indoors ||
      game.friendChat ||
      ![...game.peers.values()].some(
        (m) => !m.busy && Number.isFinite(m.x) && Math.hypot(game.p.x - (m.x ?? 0), game.p.y - (m.y ?? 0)) < 132,
      );
    buttonEl('residents').hidden = !game.owner;
    el('spaceCount').textContent = `${game.homeSlots.length}/${MAX_PLAYERS}`;
    if (game.modal === 'residents') drawResidents();
    if (game.modal === 'share') drawShare();
    syncUnread();
    if (!game.spaceEvents.some((e) => e.expires > Date.now())) el('spaceEvent').hidden = true;

    el('focusRoom').hidden = !game.indoors;
    el('appGrowth').hidden = !game.indoors || !!game.modal || game.arriving;
    el('stage').classList.toggle('in-focus', game.indoors);
    if (APP_MODE && game.indoors) stage.classList.remove('app-excursion');
    el('stage').classList.toggle('low-motion', game.state.lowMotion);
    if (game.indoors) {
      const readout = `1분마다 ${incomeRate()}코인`;
      if (el('home-income').textContent !== readout) el('home-income').textContent = readout;
      const balance = `보유 ${game.state.coins}코인`;
      if (el('home-wallet').textContent !== balance) el('home-wallet').textContent = balance;
      if (APP_MODE) {
        const coins = `🪙 ${game.state.coins}`;
        if (el('appCoins').textContent !== coins) el('appCoins').textContent = coins;
        if (el('appIncome').textContent !== readout) el('appIncome').textContent = readout;
      }
      const grow = viewGrowth(game.state, game.worldNow());
      const { level, into, need } = levelProgress(grow.xp);
      if (el('lvNum').textContent !== String(level)) el('lvNum').textContent = String(level);
      const gauges: [string, number][] = [
        ['xpFill', (into / need) * 100],
        ['loveFill', grow.affection],
        ['hungerFill', grow.hunger],
      ];
      for (const [id, pct] of gauges) {
        const width = `${Math.round(pct)}%`;
        if (el(id).style.width !== width) el(id).style.width = width;
      }
      el('xpFill').parentElement?.setAttribute('aria-valuenow', String(Math.round((into / need) * 100)));
    }
    for (const b of dockButtons) b.disabled = game.indoors;
    if (game.toastUntil && Date.now() > game.toastUntil) {
      const note = el('note');
      note.textContent = '';
      note.removeAttribute('data-catch');
      game.toastUntil = 0;
    }
  }

  return { input, hooks, refresh };
}
