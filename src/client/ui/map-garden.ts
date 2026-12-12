import { treeMature } from '../../shared/gardening';
import { CELL_H, CELL_W, cellCenter } from '../../shared/grid';
import type { Game } from '../app';
import { paintAProp } from '../render/a-furniture';
import { outdoorFrame } from '../render/outdoor-frame';
import { paintOutdoorFurnishing } from '../render/outdoor-furnishing-art';
import { curbMailbox } from '../render/world-art';
import { stamp } from './map-stamps';
import type { overviewFit } from './overview-terrain';

// Work in garden coordinates. Planted trees and furniture belong to a cell,
// not to the map's labels, and must disappear again when picked up.
export function paintMapGarden(c: CanvasRenderingContext2D, game: Game, view: ReturnType<typeof overviewFit>) {
  const ground = game.state.ground;
  const garden = game.layout.garden;
  const now = game.worldNow();
  c.save();
  c.transform(view.scale, 0, 0, view.scale, view.x, view.y);
  for (const key in ground.cells) {
    const kind = garden.groundKind(ground, +key, now);
    if (kind === 'grass' || kind === 'weed') continue;
    const { x, y } = cellCenter(+key);
    c.fillStyle = kind === 'path' ? '#f1d09b' : '#ab7955';
    c.fillRect(x - CELL_W / 2, y - CELL_H / 2, CELL_W + 1, CELL_H + 1);
    if (kind === 'seed' || kind === 'ready') {
      c.fillStyle = kind === 'ready' ? '#f9c255' : '#6a944c';
      c.fillRect(x - 11, y - 10, 22, 19);
    }
  }
  for (const key in ground.farm?.crops) {
    const { x, y } = cellCenter(+key);
    c.fillStyle = '#aa7758';
    c.fillRect(x - 20, y - 15, 40, 30);
    c.fillStyle = '#496f40';
    c.fillRect(x - 13, y - 9, 26, 16);
  }
  for (const [id, obj] of garden.gridObjects(ground)) {
    const { x, y } = cellCenter(id);
    if (obj.kind === 'apple' || obj.kind === 'orange') {
      const size = treeMature(obj, now) ? 88 : 44;
      const ready = garden.fruitReady(ground, id, now);
      const marker = ready ? (obj.kind === 'apple' ? 'trail' : 'orange') : `${obj.kind}-bare`;
      c.drawImage(stamp(marker), x - size / 2, y - size * 0.8, size, size);
    } else {
      c.save();
      c.translate(x - 64, y - 104);
      if (obj.kind === 'mailbox') curbMailbox(c);
      else paintAProp(c, obj.kind);
      c.restore();
    }
  }
  for (const item of Object.values(ground.outdoor ?? {})) {
    const frame = outdoorFrame(item);
    if (!frame) continue;
    paintOutdoorFurnishing(c, item.id, frame.x, frame.bottom, {
      width: frame.width,
      height: frame.height,
      rotation: item.rotation,
    });
  }
  c.restore();
}
