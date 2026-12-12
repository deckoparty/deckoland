import { type Point, villageMap } from '../../shared/village';
import type { Game, Place } from '../app';
import { paintMapGarden } from './map-garden';
import { houseStamp, stamp } from './map-stamps';
import { overviewFit, paintOverviewBridge, paintOverviewTerrain } from './overview-terrain';

export function mapClick(canvas: HTMLCanvasElement, event: MouseEvent): Point {
  const rect = canvas.getBoundingClientRect();
  const view = overviewFit(canvas.width, canvas.height);
  return {
    x: (((event.clientX - rect.left) * canvas.width) / rect.width - view.x) / view.scale,
    y: (((event.clientY - rect.top) * canvas.height) / rect.height - view.y) / view.scale,
  };
}

/** A name drawn on the full map, with the area a click on it covers (the text and its marker together). */
interface MapLabel {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** False for a name that only explains, such as the hut door that stays shut in a shared village. */
  go: boolean;
}
const labels = new WeakMap<HTMLCanvasElement, MapLabel[]>();

/**
 * Where a click on the full map sends the Decko: a named place, the ground itself, or nowhere.
 * `world` is the clicked spot in world pixels, as `mapClick` returns it.
 */
export function mapGoalAt(canvas: HTMLCanvasElement, game: Game, world: Point): Place | null {
  const view = overviewFit(canvas.width, canvas.height);
  const x = view.x + world.x * view.scale;
  const y = view.y + world.y * view.scale;
  for (const box of labels.get(canvas) ?? []) {
    if (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) continue;
    const place = game.places[box.key];
    return place && box.go ? place : null;
  }
  return game.isClear(world.x, world.y) ? world : null;
}

/** One keyboard focus on the chart. Arrows scan landmarks along their actual
 * east-west or north-south axis, including only doors that are open. */
export function moveMapFocus(canvas: HTMLCanvasElement, game: Game, key: string): boolean {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return false;
  const axis = key === 'ArrowLeft' || key === 'ArrowRight' ? 'x' : 'y';
  const keys = [
    ...new Set(
      labels
        .get(canvas)
        ?.filter((box) => box.go)
        .map((box) => box.key),
    ),
  ];
  keys.sort((a, b) => game.places[a]![axis] - game.places[b]![axis]);
  const dir = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
  const index = keys.indexOf(canvas.dataset.focus ?? '');
  const next =
    key === 'Home'
      ? 'home'
      : key === 'End'
        ? keys.at(-1)
        : index < 0
          ? dir > 0
            ? keys[0]
            : keys.at(-1)
          : keys[(index + dir + keys.length) % keys.length];
  if (!next) return false;
  canvas.dataset.focus = next;
  paintMap(canvas, game, true);
  return true;
}

export function paintMap(canvas: HTMLCanvasElement, game: Game, full: boolean): void {
  const c = canvas.getContext('2d')!;
  const winter = game.season === 'winter';
  const { width, height } = canvas;
  const view = overviewFit(width, height);
  const at = (p: Point) => ({ x: view.x + p.x * view.scale, y: view.y + p.y * view.scale });
  c.fillStyle = winter ? '#759fb0' : '#609fa6';
  c.fillRect(0, 0, width, height);
  paintOverviewTerrain(c, game.layout.terrain, view, { winter, bold: full });
  if (full) paintMapGarden(c, game, view);
  paintOverviewBridge(c, game.layout.terrain, view, full);
  // The mini-map traces the same waypoints as the ground stitches, never a straight line through water.
  if (!full && game.route.length && game.idle === 'awake') {
    c.beginPath();
    const from = at(game.p);
    c.moveTo(from.x, from.y);
    for (const step of game.route) {
      const p = at(step);
      c.lineTo(p.x, p.y);
    }
    c.lineWidth = 4.5;
    c.strokeStyle = '#376357aa';
    c.stroke();
    c.lineWidth = 2.25;
    c.strokeStyle = '#fff4ca';
    c.stroke();
    const end = at(game.route.at(-1)!);
    c.beginPath();
    c.arc(end.x, end.y, 4.5, 0, Math.PI * 2);
    c.fillStyle = '#bb4532';
    c.fill();
    c.stroke();
  }
  for (const slot of [...game.homeSlots, ...game.npcHomeSlots()]) {
    if (slot === game.slot) continue;
    const p = at(villageMap.homes[slot]!.door);
    const n = full ? 23 : 8;
    c.drawImage(houseStamp(game, slot), p.x - n / 2, p.y - n * 0.84, n, n);
  }
  if (full) {
    const drawn: MapLabel[] = [];
    labels.set(canvas, drawn);
    const focus = canvas.dataset.focus;
    const description = focus
      ? `${game.places[focus]!.label}. Enter로 걸어가기`
      : '섬 지도. 방향키로 장소를 고르고 Enter로 걸어가세요.';
    if (canvas.getAttribute('aria-label') !== description) canvas.setAttribute('aria-label', description);
    const mark = (key: string, dx: number, dy: number, alignment: CanvasTextAlign = 'center', open = true) => {
      const spot = game.places[key]!;
      const p = at(spot);
      // Lots 5 and 6 flank the tree. Keep its crown out of their door markers.
      const compactTree = key === 'climb' && game.slot >= 4;
      const size = compactTree
        ? 24
        : ['hut', 'west', 'harbor'].includes(key)
          ? 26
          : ['farm', 'trail', 'south'].includes(key)
            ? 32
            : 38;
      const top = p.y - size * 0.74;
      c.save();
      if (!open) c.globalAlpha = 0.6;
      c.drawImage(key === 'home' ? houseStamp(game, game.slot) : stamp(key), p.x - size / 2, top, size, size);
      c.restore();
      const label = open ? spot.label! : '뱀 오두막 · 혼자 마을';
      c.font = open ? '750 20px system-ui' : '700 17px system-ui';
      const w = c.measureText(label).width;
      const left = Math.max(
        5,
        Math.min(width - w - 5, p.x + dx - (alignment === 'center' ? w / 2 : alignment === 'right' ? w : 0)),
      );
      const y = p.y + dy;
      c.textAlign = 'left';
      c.lineJoin = 'round';
      c.lineWidth = 5.5;
      c.strokeStyle = focus === key ? '#244a3c' : '#fff6da';
      c.strokeText(label, left, y);
      c.fillStyle = focus === key ? '#ffffff' : open ? '#354737' : '#745641';
      c.fillText(label, left, y);
      const box = (x: number, y: number, w: number, h: number) => ({ key, x, y, w, h, go: open });
      // Keep the real marker and its text as separate hit targets. Nearby places can share a bank.
      drawn.push(box(p.x - size / 2, top, size, size), box(left - 3, y - 20, w + 6, 26));
    };
    const tree = (key: string, id: string, dx: number, dy: number, size: number) => {
      const p = at(game.places[key]!);
      c.drawImage(stamp(id), p.x + dx - size / 2, p.y + dy - size / 2, size, size);
    };
    tree('north', 'north', -19, -2, 29);
    tree('north', 'north', 18, -3, 26);
    mark('pond', 0, 30);
    mark('north', 0, 30);
    // The second door sits just above this label. Its footprint must remain tappable.
    mark('climb', 21, game.slot === 1 ? 24 : 6, 'left');
    mark('trail', 0, 36);
    mark('hut', 22, 3, 'left', !game.owner);
    mark('west', 0, 31);
    if (!__IOS_SOLO__) mark('harbor', 0, -30);
    mark('farm', -21, 7, 'right');
    mark('south', -22, 6, 'right');
    mark('plaza', 0, 30);
    mark('shop', -23, 3, 'right');
    const homeAtWestEdge = game.slot >= 4;
    mark('home', homeAtWestEdge ? 22 : -23, 0, homeAtWestEdge ? 'left' : 'right');
    // Resolve any shared border in the same order the eye sees it: topmost first.
    drawn.reverse();
  } else {
    for (const key of ['shop', 'home']) {
      const p = at(game.places[key]!);
      c.drawImage(key === 'home' ? houseStamp(game, game.slot) : stamp(key), p.x - 9, p.y - 14, 18, 18);
    }
  }
  for (const peer of game.peers.values())
    if (!peer.busy && peer.x != null && peer.y != null) {
      const p = at({ x: peer.x, y: peer.y });
      c.fillStyle = '#456050';
      c.beginPath();
      c.arc(p.x, p.y, full ? 4 : 2.6, 0, Math.PI * 2);
      c.fill();
    }
  if (game.arriving) return;
  if (full && canvas.dataset.focus) {
    const p = at(game.places[canvas.dataset.focus]!);
    c.beginPath();
    c.arc(p.x, p.y - 8, 22, 0, Math.PI * 2);
    c.lineWidth = 6;
    c.strokeStyle = '#244a3c';
    c.stroke();
    c.lineWidth = 3;
    c.strokeStyle = '#fff5a1';
    c.stroke();
  }
  const me = at(game.p);
  c.fillStyle = '#b83c2e';
  c.beginPath();
  c.arc(me.x, me.y, full ? 8 : 5, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = full ? 3 : 2;
  c.strokeStyle = '#fffced';
  c.stroke();
  c.fillStyle = '#fff4d2';
  c.beginPath();
  c.arc(me.x, me.y, full ? 3.5 : 2, 0, Math.PI * 2);
  c.fill();
}
