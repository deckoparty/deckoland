// The chart borrows the game's contours, not its textures. Rounded joins are
// confined to each existing segment; they cannot rearrange a bank or a route.
import { cellCenter } from '../../shared/grid';
import type { Point } from '../../shared/map';
import type { Terrain } from '../../shared/terrain';
import { villageMap } from '../../shared/village';
import { BRIDGE_LANDING } from '../../shared/walkable';

export const overviewBounds = villageMap.bounds;
export function overviewFit(w: number, h: number) {
  const bounds = overviewBounds;
  const scale = Math.min((w - 12) / bounds.w, (h - 12) / bounds.h);
  return { scale, x: (w - bounds.w * scale) / 2 - bounds.x * scale, y: (h - bounds.h * scale) / 2 - bounds.y * scale };
}

const caches = new WeakMap<
  Terrain,
  { land: Path2D; beach: Path2D; clearings: Path2D; river: Path2D; pond: Path2D; shelves: Path2D[] }
>();

// Simplify to chart scale before rounding. The maximum displacement is
// under one logical tile, leaving broad channels, coves and islands intact.
function trim(points: readonly Point[], tolerance: number): Point[] {
  const a = points[0]!;
  const b = points.at(-1)!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  let longest = tolerance * tolerance;
  let split = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const t = length ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
    const gap = (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2;
    if (gap > longest) {
      longest = gap;
      split = i;
    }
  }
  if (split < 0) return [a, b];
  return [...trim(points.slice(0, split + 1), tolerance).slice(0, -1), ...trim(points.slice(split), tolerance)];
}

function chartRing(ring: readonly Point[]): readonly Point[] {
  if (ring.length < 10) return ring;
  const a = ring[0]!;
  let split = 1;
  let farthest = 0;
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i]!;
    const gap = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
    if (gap > farthest) {
      split = i;
      farthest = gap;
    }
  }
  const reduced = [
    ...trim(ring.slice(0, split + 1), 32).slice(0, -1),
    ...trim([...ring.slice(split), a], 32).slice(0, -1),
  ];
  return reduced.length < 4 ? ring : reduced;
}

function contour(rings: readonly (readonly Point[])[]): Path2D {
  const path = new Path2D();
  for (const original of rings) {
    const ring = chartRing(original);
    if (ring.length < 3) continue;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!;
      const before = ring[(i + ring.length - 1) % ring.length]!;
      const after = ring[(i + 1) % ring.length]!;
      const cut = (toward: Point) => {
        const length = Math.hypot(toward.x - p.x, toward.y - p.y);
        const fraction = length ? Math.min(0.48, 60 / length) : 0;
        return { x: p.x + (toward.x - p.x) * fraction, y: p.y + (toward.y - p.y) * fraction };
      };
      const start = cut(before);
      const end = cut(after);
      if (i) path.lineTo(start.x, start.y);
      else path.moveTo(start.x, start.y);
      path.quadraticCurveTo(p.x, p.y, end.x, end.y);
    }
    path.closePath();
  }
  return path;
}

function paths(terrain: Terrain) {
  const cached = caches.get(terrain);
  if (cached) return cached;
  const { grid, shore, river, pond } = terrain;
  const lake = new Path2D();
  lake.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, Math.PI * 2);
  const realBeaches = grid?.beach.rings.filter(
    (ring) =>
      Math.abs(
        ring.reduce((sum, p, i) => {
          const q = ring[(i + 1) % ring.length]!;
          return sum + p.x * q.y - p.y * q.x;
        }, 0),
      ) > 6800,
  );
  const next = {
    land: contour(grid?.land.rings ?? [shore]),
    beach: contour(realBeaches ?? []),
    clearings: contour(grid?.clearings?.rings ?? []),
    river: contour(grid?.river.rings ?? [river]),
    pond: grid ? contour(grid.pond.rings) : lake,
    shelves: terrain.elevation
      ? [contour(terrain.elevation.shelves[1].rings), contour(terrain.elevation.shelves[2].rings)]
      : [],
  };
  caches.set(terrain, next);
  return next;
}

export function paintOverviewTerrain(
  c: CanvasRenderingContext2D,
  terrain: Terrain,
  view: ReturnType<typeof overviewFit>,
  { winter = false, bold = false }: { winter?: boolean; bold?: boolean } = {},
): void {
  const shape = paths(terrain);
  const water = winter ? '#759fb0' : '#609fa6';
  const shallows = winter ? '#aacdd2' : '#9ccbc1';
  c.save();
  c.transform(view.scale, 0, 0, view.scale, view.x, view.y);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const width = (n: number) => n / view.scale;
  c.strokeStyle = shallows;
  c.lineWidth = width(bold ? 8 : 3);
  c.stroke(shape.land);
  c.fillStyle = winter ? '#dbe5d7' : '#a5be7d';
  c.fill(shape.land, 'evenodd');
  c.clip(shape.land, 'evenodd');
  if (!winter) {
    c.fillStyle = '#d1bb83';
    c.fill(shape.clearings, 'evenodd');
  }
  c.fillStyle = winter ? '#eee4cc' : '#ebd7a0';
  c.fill(shape.beach, 'evenodd');
  // Keep the exposed banks and stair markers above both ground materials.
  c.strokeStyle = winter ? '#909a957c' : '#6d673e80';
  c.lineWidth = width(bold ? 1.5 : 0.6);
  for (const shelf of shape.shelves) c.stroke(shelf);
  if (bold && terrain.elevation) {
    for (const { lower, upper } of terrain.elevation.blueprint.ramps) {
      const a = cellCenter(lower),
        b = cellCenter(upper);
      c.save();
      c.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
      c.rotate(Math.atan2(a.y - b.y, a.x - b.x));
      c.fillStyle = '#936f4a';
      c.fillRect(-21, -17, 42, 34);
      c.fillStyle = '#ffe0a8';
      for (const dx of [-17, -4, 9]) c.fillRect(dx, -14, 8, 28);
      c.restore();
    }
  }
  for (const path of [shape.river, shape.pond]) {
    c.strokeStyle = shallows;
    c.lineWidth = width(bold ? 3.5 : 1.5);
    c.stroke(path);
    c.fillStyle = water;
    c.fill(path, 'evenodd');
  }
  c.restore();
}

export function paintOverviewBridge(
  c: CanvasRenderingContext2D,
  terrain: Terrain,
  view: ReturnType<typeof overviewFit>,
  bold: boolean,
) {
  if (terrain.elevation && !terrain.elevation.bridge) return;
  const { x, y, w, h } = BRIDGE_LANDING;
  const depth = Math.max(h * view.scale, bold ? 4 : 2);
  const left = view.x + x * view.scale;
  const top = view.y + (y + h / 2) * view.scale - depth / 2;
  c.fillStyle = '#775b48';
  c.fillRect(left, top, w * view.scale, depth);
  if (bold) {
    c.fillStyle = '#e7c594';
    c.fillRect(left, top + 1, w * view.scale, Math.max(1, depth - 2));
  }
}
