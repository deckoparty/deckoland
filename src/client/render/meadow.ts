import type { GridTerrain } from '../../shared/grid-terrain';
import type { Point, Rect } from '../../shared/map';
import type { Season } from '../../shared/seasons';
import { WINGS } from '../butterfly-walk';
import { grain } from './coast';

type Ink = CanvasRenderingContext2D;

export function dab(g: Ink, x: number, y: number, w: number, h: number, color: string, tilt = 0): void {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, w, h, tilt, 0, Math.PI * 2);
  g.fill();
}

/** One brush, used for the tiny ground rosettes and the flowers on the windowsill. */
export function daisy(g: Ink, x: number, y: number, r: number, color: string): void {
  for (let i = 0; i < 5; i++) {
    const a = 1.257 * i - 0.25;
    dab(g, x + Math.cos(a) * r * 0.57, y + Math.sin(a) * r * 0.45, r * 0.51, r * 0.39, color, a);
  }
  dab(g, x, y, r * 0.38, r * 0.32, '#edaa3d');
}

const flowers = {
  spring: ['#fffbea', '#ffb89f', '#fffced', '#ffe681'],
  summer: ['#fff8d6', '#ffcf59', '#ffec9a', '#fffdf0'],
  autumn: ['#ffc862', '#f28b58', '#ffdb77', '#fff4cb'],
  winter: ['#fffefa', '#a4c3d4', '#fffefa', '#f59e89'],
};

/** Irregular drifts in world space, baked once with the ground. There's no repeating flower tile.
 * Garden beds, paths and buildings paint over these marks. Never add an interactable silhouette. */
export function scatterMeadow(
  g: Ink,
  box: Rect,
  grid: GridTerrain,
  season: Season,
  places: Readonly<Record<string, Point>>,
): void {
  const snow = season === 'winter';
  const autumn = season === 'autumn';
  const wash = snow ? '#a2bdcb33' : autumn ? '#d5954140' : '#57966034';
  const leaf = snow ? '#80a0a875' : autumn ? '#a6784195' : '#42775390';
  const sun = snow ? '#ffffffd9' : autumn ? '#fff0a4b0' : '#e7f59899';
  const petals = flowers[season];
  g.save();
  g.translate(-box.x, -box.y);
  // Subsequent passes are restricted by position rather than a giant, complex per-mark clip.
  const turf = (x: number, y: number) =>
    grid.land.contains(x, y) && !grid.beach.contains(x, y) && !grid.pond.contains(x, y) && !grid.river.contains(x, y);
  for (let y = box.y; y < box.y + box.h; y += 69) {
    for (let x = box.x; x < box.x + box.w; x += 88) {
      const seed = x * 197 + y * 937;
      const u = x + grain(seed) * 88;
      const v = y + grain(seed + 1) * 69;
      if (!turf(u, v)) continue;
      const size = grain(seed + 2);
      const rich = size > 0.63;
      const radius = 14 + size * 25;
      if (rich && turf(u - radius, v) && turf(u + radius, v) && turf(u, v - 17) && turf(u, v + 17)) {
        // Overlapping low scallops, lighter towards the sun. Leave gaps for the eye to rest.
        for (let i = -1; i <= 1; i++) {
          dab(
            g,
            u + i * radius * 0.48,
            v + grain(seed + 5 + i) * 6 - 3,
            radius * 0.54,
            6 + grain(seed + 9 + i) * 7,
            i === 1 ? wash : '#ffffc51a',
            -0.09,
          );
        }
      }
      for (let i = 0; i < (rich ? 8 : 3); i++) {
        const j = seed + 23 * i + 12;
        const px = u + (grain(j) - 0.5) * radius * 2;
        const py = v + (grain(j + 1) - 0.5) * radius;
        if (!turf(px, py)) continue;
        const s = 0.55 + grain(j + 2) * 0.64;
        if (i > 3 || !rich) {
          dab(g, px, py, 3.1 * s, 1.3 * s, i % 2 ? sun : leaf, grain(j + 3) - 0.52);
          if (i % 2) dab(g, px + 5 * s, py - 2, 2.2 * s, 1.1 * s, sun, -0.85);
        } else {
          dab(g, px + 1, py + 1, 6 * s, 1.7 * s, wash);
          dab(g, px - 2 * s, py - 2 * s, 3.6 * s, 1.7 * s, leaf, 0.61);
          dab(g, px + 3 * s, py - 3 * s, 4.4 * s, 1.9 * s, leaf, -0.74);
          if (size > 0.84 && (!snow || size > 0.975)) {
            daisy(g, px, py - 5 * s, 3.65 * s, petals[Math.floor(grain(seed + 33) * 4)]!);
          } else dab(g, px, py - 3 * s, 3.7 * s, 1.6 * s, sun, -1.36);
        }
      }
    }
  }
  // Each butterfly belongs to a different patch. Leave an open landing in the middle and
  // keep the blooms under the gardening layer, never on top of a player's paths or crops.
  for (const [index, wing] of WINGS.entries()) {
    const p = places[wing.place]!;
    for (let n = 0; n < 28; n++) {
      const seed = index * 5501 + n * 17;
      const a = grain(seed + 1) * 6.28;
      const r = 54 + grain(seed + 2) ** 2 * 134;
      const x = p.x + r * Math.cos(a),
        y = p.y + r * Math.sin(a) * 0.67;
      if (!turf(x, y) || !turf(x - 21, y) || !turf(x + 21, y) || !turf(x, y + 14) || !turf(x, y - 20)) continue;
      dab(g, x, y, 19, 6, snow ? '#a9bbc64a' : '#4f924626', -0.17);
      for (let i = 0; i < 3; i++) {
        const sx = x + i * 13 - 13 + grain(seed + 17 + i) * 7,
          sy = y + grain(seed + 3 + i) * 14 - 7;
        const h = 5 + grain(seed + 6 + i) * 10;
        if (i === 2 && grain(seed + 37) < 0.36) continue;
        const green = snow ? '#669b92' : '#478353';
        dab(g, sx + 4, sy - 4, 6, 2.4, green, -0.65);
        dab(g, sx - 3, sy - 3, 5, 2.1, snow ? '#9caea8' : '#96bf60', 0.72);
        dab(g, sx, sy - h * 0.5, 0.85, h * 0.5, green);
        if (index === 2) {
          // Sea lavender has a narrow tip, unlike the daisies in the orchard.
          for (let j = 0; j < 4; j++)
            dab(
              g,
              sx + (-1) ** j,
              sy - h - j * 2.3,
              2.8 - j * 0.29,
              2.6,
              j === 3 ? '#fbffeb' : j === 0 ? '#548aa7' : '#90dbef',
            );
        } else
          daisy(g, sx, sy - h, 3.8 + grain(seed + 12 + i) * 3, grain(seed + 43 + i) < 0.35 ? wing.mark : wing.wing);
      }
    }
  }
  g.restore();
}
