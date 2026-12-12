import { CELL_H, CELL_W, cellCenter } from '../../shared/grid';
import { type Point, villageMap } from '../../shared/village';
import type { Game, Place } from '../app';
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

export function paintMap(canvas: HTMLCanvasElement, game: Game, full: boolean): void {
  const c = canvas.getContext('2d')!;
  const winter = game.season === 'winter';
  const { places } = game.layout.terrain;
  const { width, height } = canvas;
  const view = overviewFit(width, height);
  const at = (p: Point) => ({ x: view.x + p.x * view.scale, y: view.y + p.y * view.scale });
  c.fillStyle = winter ? '#759fb0' : '#609fa6';
  c.fillRect(0, 0, width, height);
  paintOverviewTerrain(c, game.layout.terrain, view, { winter, bold: full });
  if (full) {
    const ground = game.state.ground;
    c.fillStyle = '#dcc08d';
    const w = CELL_W * view.scale;
    const h = CELL_H * view.scale;
    for (const key in ground.cells) {
      if (game.layout.garden.groundKind(ground, +key, 0) !== 'path') continue;
      const p = at(cellCenter(+key));
      // The rectangles share edges so adjacent actual paths form one calm trace.
      c.fillRect(p.x - w / 2, p.y - h / 2, w + 0.4, h + 0.4);
    }
  }
  paintOverviewBridge(c, view, full);
  for (const slot of game.homeSlots) {
    const p = at(villageMap.homes[slot]!.door);
    const n = full ? 9 : 4;
    c.fillStyle = slot === game.slot ? (winter ? '#8c765a' : '#f5eed4') : '#647e62';
    c.fillRect(p.x - n * 0.5, p.y - n, n, n);
  }
  const drawn: MapLabel[] = [];
  labels.set(canvas, drawn);
  if (full) {
    c.font = '700 19px system-ui';
    c.fillStyle = '#394e42';
    const name = (
      key: string,
      text: string,
      dx: number,
      dy: number,
      side: 'above' | 'below' | 'right' = 'above',
      go = true,
    ) => {
      const spot = game.places[key];
      if (!spot) return;
      const p = at(spot);
      const half = c.measureText(text).width / 2;
      // A centred name stays inside the map; the west coast leaves little room on the left.
      const x = side === 'right' ? p.x + dx : Math.min(Math.max(p.x + dx, half + 6), width - half - 6);
      c.textAlign = side === 'right' ? 'left' : 'center';
      c.fillText(text, x, p.y + dy);
      const left = side === 'right' ? x : x - half;
      const x0 = Math.min(left - 3, p.x - 8);
      const y0 = Math.min(p.y + dy - 18, p.y - 8);
      drawn.push({
        key,
        x: x0,
        y: y0,
        w: Math.max(left + half * 2 + 3, p.x + 8) - x0,
        h: Math.max(p.y + dy + 5, p.y + 8) - y0,
        go,
      });
    };
    const marker = (key: string, open: boolean) => {
      const spot = game.places[key];
      if (!spot) return;
      const p = at(spot);
      c.beginPath();
      c.arc(p.x, p.y, 5, 0, Math.PI * 2);
      c.fillStyle = open ? '#7a4a2a' : '#fff8e6';
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = open ? '#fff8e6' : '#7a4a2a';
      c.stroke();
    };
    // The two play spots on the west coast have no signboard in the world, so the map names and marks them.
    // A shared village sees the hut as a name only: its door stays shut there, so the map does not send anyone to it.
    const shared = !!game.owner;
    marker('hut', !shared);
    marker('climb', true);
    name('hut', shared ? '뱀 오두막 · 혼자 마을' : '뱀 오두막', 0, -9, 'above', !shared);
    name('climb', '도토리나무', 9, 6, 'right');
    for (const key of ['north', 'south', 'pond', 'trail', 'plaza', 'west'])
      name(
        key,
        key === 'trail' ? '과수원' : key === 'plaza' ? '광장' : places[key]!.label,
        key === 'west' ? 12 : 0,
        // The sandbar's name goes under its spot: the hut's door sits right above it.
        key === 'west' ? 26 : -6,
        key === 'west' ? 'below' : 'above',
      );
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
  const me = at(game.p);
  c.fillStyle = '#314a3f';
  c.beginPath();
  c.arc(me.x, me.y, full ? 7 : 4, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff4d2';
  c.beginPath();
  c.arc(me.x, me.y, full ? 3.5 : 2, 0, Math.PI * 2);
  c.fill();
}
