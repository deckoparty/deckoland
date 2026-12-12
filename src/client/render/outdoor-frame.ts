import { stairWidth } from '../../shared/elevation-movement';
import { CELL_H, CELL_W, cellCenter } from '../../shared/grid';
import { type OutdoorPlacement, outdoorPlacementCells, outdoorSpec } from '../../shared/outdoor-catalog';

// Furniture grows southeast from its anchor, but a stair's high landing
// can also be north or west. Use the same bottom-centre on the map and in play.
export function outdoorFrame(item: OutdoorPlacement) {
  const cells = outdoorPlacementCells(item);
  if (!cells?.length) return;
  const a = cellCenter(item.anchor),
    b = cellCenter(cells.at(-1)!);
  const stairs = outdoorSpec(item.id)?.use === 'stairs';
  const width = stairs && a.x === b.x ? stairWidth(false) : Math.abs(a.x - b.x) + CELL_W;
  const height = stairs && a.y === b.y ? stairWidth(true) : Math.abs(a.y - b.y) + CELL_H;
  return { x: (a.x + b.x) / 2, bottom: (a.y + b.y + height) / 2, width, height };
}
