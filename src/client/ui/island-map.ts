import { CELL_H, CELL_W, cellCenter } from '../../shared/grid';
import { type Point, villageMap } from '../../shared/village';
import type { Game } from '../app';
import { overviewFit, paintOverviewBridge, paintOverviewTerrain } from './overview-terrain';

export function mapClick(canvas: HTMLCanvasElement, event: MouseEvent): Point {
  const rect = canvas.getBoundingClientRect();
  const view = overviewFit(canvas.width, canvas.height);
  return {
    x: (((event.clientX - rect.left) * canvas.width) / rect.width - view.x) / view.scale,
    y: (((event.clientY - rect.top) * canvas.height) / rect.height - view.y) / view.scale,
  };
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
