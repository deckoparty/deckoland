import { type Point, villageMap } from '../../shared/village';
import { BRIDGE_LANDING } from '../../shared/walkable';
import type { Game } from '../app';
import { A_TERRAIN_INK, WINTER_TERRAIN_INK } from '../render/a-surfaces';

const bounds = villageMap.bounds;

function fit(w: number, h: number) {
  const scale = Math.min((w - 12) / bounds.w, (h - 12) / bounds.h);
  return { scale, x: (w - bounds.w * scale) / 2 - bounds.x * scale, y: (h - bounds.h * scale) / 2 - bounds.y * scale };
}

export function mapClick(canvas: HTMLCanvasElement, event: MouseEvent): Point {
  const rect = canvas.getBoundingClientRect();
  const view = fit(canvas.width, canvas.height);
  return {
    x: (((event.clientX - rect.left) * canvas.width) / rect.width - view.x) / view.scale,
    y: (((event.clientY - rect.top) * canvas.height) / rect.height - view.y) / view.scale,
  };
}

export function paintMap(canvas: HTMLCanvasElement, game: Game, full: boolean): void {
  const c = canvas.getContext('2d')!;
  const winter = game.season === 'winter';
  const ink = winter ? WINTER_TERRAIN_INK : A_TERRAIN_INK;
  const { grid, elevation, shore, pond: lake, river, places } = game.layout.terrain;
  const { width, height } = canvas;
  const view = fit(width, height);
  const at = (p: Point) => ({ x: view.x + p.x * view.scale, y: view.y + p.y * view.scale });
  const polygon = (points: readonly Point[], color: string) => {
    c.fillStyle = color;
    c.beginPath();
    for (const [i, p] of points.entries()) {
      const q = at(p);
      if (i) c.lineTo(q.x, q.y);
      else c.moveTo(q.x, q.y);
    }
    c.closePath();
    c.fill();
  };
  const trace = (rings: readonly (readonly Point[])[]) => {
    c.beginPath();
    for (const ring of rings) {
      for (const [i, p] of ring.entries()) {
        const q = at(p);
        if (i) c.lineTo(q.x, q.y);
        else c.moveTo(q.x, q.y);
      }
      c.closePath();
    }
  };
  c.fillStyle = grid || winter ? ink.water : '#83afb3';
  c.fillRect(0, 0, width, height);
  if (grid) {
    trace(grid.land.rings);
    c.fillStyle = ink.grass;
    c.fill('evenodd');
  } else polygon(shore, winter ? ink.grass : '#b6c594');
  if (full) {
    c.strokeStyle = winter ? '#d7e2da' : '#e4d7b6';
    c.lineWidth = 3;
    c.stroke();
  }
  c.save();
  c.clip('evenodd');
  if (grid) {
    trace(grid.beach.rings);
    c.fillStyle = ink.sand;
    c.fill('evenodd');
    if (elevation) {
      for (const tier of [1, 2] as const) {
        trace(elevation.shelves[tier].rings);
        c.fillStyle = winter ? (tier === 1 ? '#c5d5d3' : '#eff2e7') : tier === 1 ? '#9cae75' : '#bccb92';
        c.fill('evenodd');
      }
    }
    c.fillStyle = ink.water;
    for (const shape of [grid.river, grid.pond]) {
      trace(shape.rings);
      c.fill('evenodd');
    }
  } else {
    polygon(river, winter ? ink.water : '#81a9af');
    const pond = at(lake);
    c.fillStyle = winter ? ink.water : '#81a9af';
    c.beginPath();
    c.ellipse(pond.x, pond.y, lake.rx * view.scale, lake.ry * view.scale, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  const bridge = at(BRIDGE_LANDING);
  const depth = BRIDGE_LANDING.h * view.scale;
  const mark = Math.max(depth, full ? 4 : 2);
  c.fillStyle = '#766b53';
  c.fillRect(bridge.x, bridge.y + (depth - mark) / 2, BRIDGE_LANDING.w * view.scale, mark);
  for (const slot of game.homeSlots) {
    const p = at(villageMap.homes[slot]!.door);
    const n = full ? 9 : 4;
    c.fillStyle = slot === game.slot ? (winter ? '#8c765a' : '#f5eed4') : '#647e62';
    c.fillRect(p.x - n * 0.5, p.y - n, n, n);
  }
  if (full) {
    c.font = '700 19px system-ui';
    c.textAlign = 'center';
    c.fillStyle = '#394e42';
    for (const name of ['north', 'south', 'pond', 'trail', 'plaza', 'west']) {
      const spot = places[name]!;
      const p = at(spot);
      const x = name === 'west' ? p.x + 12 : p.x;
      c.fillText(name === 'trail' ? '과수원' : name === 'plaza' ? '광장' : spot.label, x, p.y - 6);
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
