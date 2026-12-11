/** Snow is drawn from an unbounded lattice in world coordinates, not recycled at viewport edges. */
export interface SnowView {
  x: number;
  y: number;
  zoom: number;
  width: number;
  height: number;
}

const layers = [
  { depth: 0.68, separation: 128, wind: 6, fall: 19, size: 0.86, opacity: 0.43 },
  { depth: 1, separation: 119, wind: 11, fall: 32, size: 1.28, opacity: 0.82 },
] as const;

export const snowLayers = layers;

function seed(x: number, y: number, layer: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x85ebca6b) ^ Math.imul(layer + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x7feb352d);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

export function flakes(
  index: number,
  view: SnowView,
  seconds: number,
  emit: (x: number, y: number, radius: number) => void,
): number {
  const layer = layers[index]!;
  const { separation: cell, depth, wind, fall, size } = layer;
  const { zoom, width, height } = view;
  if (!Number.isFinite(zoom) || zoom <= 0) return 0;
  const driftX = seconds * wind;
  const driftY = seconds * fall;
  const left = view.x * depth - driftX;
  const top = view.y * depth - driftY;
  const right = left + width / zoom;
  const bottom = top + height / zoom;
  let total = 0;
  for (let row = Math.floor((top - cell) / cell); row < Math.ceil((bottom + cell) / cell); row++) {
    for (let column = Math.floor((left - cell) / cell); column < Math.ceil((right + cell) / cell); column++) {
      const phase = seed(column, row, index);
      const side = seed(column, row, index + 2);
      const high = seed(column, row, index + 4);
      const wave = Math.sin(seconds * (0.56 + phase * 0.37) + phase * 18) * (6 + phase * 7);
      const x = ((column + side) * cell - left + wave) * zoom;
      const y = ((row + high) * cell - top) * zoom;
      if (x < -5 || x > width + 5 || y < -5 || y > height + 5) continue;
      const radius = size * (0.68 + phase * 0.64) * Math.min(1.6, Math.max(0.8, zoom));
      emit(x, y, radius);
      if (++total >= 142) return total;
    }
  }
  return total;
}
