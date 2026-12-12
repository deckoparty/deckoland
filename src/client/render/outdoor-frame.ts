import { CELL_H, CELL_W, cellCenter } from '../../shared/grid';
import { type OutdoorPlacement, outdoorPlacementCells } from '../../shared/outdoor-catalog';

// Furniture grows southeast from its anchor, but a stair's high landing
// can also be north or west. Use the same bottom-centre on the map and in play.
export function outdoorFrame(item: OutdoorPlacement) {
  const cells = outdoorPlacementCells(item);
  if (!cells?.length) return;
  const a = cellCenter(item.anchor),
    b = cellCenter(cells.at(-1)!);
  return {
    x: (a.x + b.x) / 2,
    bottom: Math.max(a.y, b.y) + CELL_H / 2,
    width: Math.abs(a.x - b.x) + CELL_W,
    height: Math.abs(a.y - b.y) + CELL_H,
  };
}
