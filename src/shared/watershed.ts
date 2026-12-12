import { NORTH_ROWS, SOUTH_ROWS } from './grid';
import { seededRandom, type TerrainFamily } from './map-recipe';
import type { HeightTier } from './terrain-blueprint';

/** V6. Lay out one continuous channel, then cut its valley into both banks.
 * Coordinates are grid columns/rows, flowing towards increasing y. */
export function watershed(seed: string, family: TerrainFamily) {
  const random = seededRandom(seed, 'watershed-v6');
  const phase = random() * Math.PI * 2;
  const bend = 2 + random() * 2;
  const spring = 46 + Math.floor(random() * 4);
  const source = {
    inlet: -NORTH_ROWS, // salt water from coast to coast, not a mountain spring
    waterfall: -7 + Math.floor(random() * 2),
    wetlands: 14 + Math.floor(random() * 4),
    peninsula: 17 + Math.floor(random() * 6),
  }[family];
  // Leave a neck between the pool and the crest, and vary both drops.
  const upperLip = source + 4 + Math.floor(random() * 2);
  const lowerLip = 4 + Math.floor(random() * 3);
  const rows = new Map<number, { center: number; radius: number }>();
  let previous = spring;
  for (let y = source; y < SOUTH_ROWS; y++) {
    const age = y - source;
    let center = Math.round(49 + bend * Math.sin(phase + y / 5));
    let radius = 1;
    if (family === 'inlet') {
      // Only the strait has abutments. Stay straight through the village,
      // flaring out to meet the sea well beyond either end of the deck.
      const drift = Math.max(0, Math.abs(y - 14) - 3);
      center = 49 + Math.sign(center - 49) * Math.min(Math.abs(center - 49), drift);
      if (y < -3 || y > 26) radius = 2;
    } else {
      // The spring is a pool, not the squared-off end of a pipe. Each
      // lip spans the full width of the stream, even on a bend.
      if (age < (family === 'waterfall' ? 3 : 4)) {
        center = spring;
        radius = age === 0 ? 1 : family === 'wetlands' ? 3 : 2;
      }
      if (family === 'waterfall' && y <= lowerLip + 1) {
        center = Math.min(51, center);
        if (y === upperLip || y === lowerLip) center = previous;
      }
      if (family === 'peninsula') center += 3;
      center = Math.max(previous - 1, Math.min(previous + 1, center));
    }
    previous = center;
    rows.set(y, { center, radius });
  }
  return {
    midstream: { x: rows.get(22)!.center, y: 22 },
    channel(x: number, y: number) {
      const row = rows.get(y);
      return row && Math.abs(x - row.center) <= row.radius;
    },
    // Keep a broad, walkable rim behind the spring. On the strait, put
    // the high meadow west of the pond, out of the new tidal valley.
    headland(x: number, y: number) {
      if (family === 'inlet') return Math.hypot((x - 12) / 13, (y + 9) / 5) < 1;
      return family === 'waterfall' && Math.hypot((x - spring) / 10, (y + 5) / 6.5) < 1;
    },
    grade(x: number, y: number, hillside: HeightTier): HeightTier {
      if (family === 'waterfall' && x >= 42) {
        // Hold the lip level across the stream, then sweep back past the
        // eastern house rather than cutting a vertical wall to the coast.
        const east = Math.max(0, x - 54);
        if (y < upperLip - east) return 2;
        return y < Math.max(0, lowerLip - 2 * east) ? 1 : 0;
      }
      if (family === 'inlet') {
        const { center, radius } = rows.get(y)!;
        const bank = Math.abs(center - x) - radius;
        if (bank <= 3) return 0;
        if (bank <= 5 && hillside === 2) return 1;
      }
      return hillside;
    },
  };
}
