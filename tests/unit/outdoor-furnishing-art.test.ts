import { afterAll, beforeAll, expect, test } from 'bun:test';
import { outdoorFurnishingThumbnail, paintOutdoorFurnishing } from '../../src/client/render/outdoor-furnishing-art';

const kinds = [
  'wood-stairs',
  'stone-stairs',
  'ramp',
  'cliff-rail',
  'streetlamp',
  'trail-marker',
  'drink-vending',
  'snack-cart',
  'notice-board',
  'fountain',
  'outdoor-table',
  'flower-display',
  'slide',
  'swing',
  'seesaw',
  'sandbox',
  'spring-rider',
  'fishing-platform',
  'parasol',
  'hammock',
  'fish-crate',
  'gear-rack',
  'buoy-decor',
  'planter-box',
  'vine-arch',
  'clothesline',
  'rain-barrel',
  'bird-feeder',
  'folding-chair',
  'picnic-basket',
  'grill',
  'lantern',
  'small-campfire',
];

class RecordedPath {
  points: [number, number][] = [];
  constructor(readonly svg?: string) {}
  moveTo(x: number, y: number) {
    this.points.push([x, y]);
  }
  lineTo(x: number, y: number) {
    this.points.push([x, y]);
  }
  closePath() {}
}

const pathDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Path2D');
beforeAll(() => {
  Object.defineProperty(globalThis, 'Path2D', { configurable: true, value: RecordedPath });
});
afterAll(() => {
  if (pathDescriptor) Object.defineProperty(globalThis, 'Path2D', pathDescriptor);
  else Reflect.deleteProperty(globalThis, 'Path2D');
});

function brush() {
  const draws: unknown[] = [];
  const alphas: number[] = [];
  const stack: number[] = [];
  const scales: number[][] = [];
  const transforms: number[][] = [];
  const g = {
    globalAlpha: 0.8,
    fillStyle: '',
    strokeStyle: '',
    save() {
      stack.push(this.globalAlpha);
    },
    restore() {
      this.globalAlpha = stack.pop()!;
    },
    translate() {},
    setLineDash() {},
    scale(...n: number[]) {
      scales.push(n);
    },
    transform(...n: number[]) {
      transforms.push(n);
    },
    fill(p: RecordedPath) {
      alphas.push(this.globalAlpha);
      draws.push([this.fillStyle, p.svg ?? p.points]);
    },
    stroke(p: RecordedPath) {
      draws.push([this.strokeStyle, p.svg]);
    },
    fillRect(...n: number[]) {
      draws.push([this.fillStyle, ...n]);
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };
  return { ctx: g as unknown as CanvasRenderingContext2D, draws, alphas, stack, scales, transforms };
}

test('every public art ID paints distinguishable geometry and releases its canvas state', () => {
  const traces = new Set<string>();
  for (const kind of kinds) {
    const { ctx, draws, stack } = brush();
    expect(paintOutdoorFurnishing(ctx, kind, 21, 37, { lit: true })).toBe(true);
    expect(draws.length).toBeGreaterThan(4);
    expect(stack).toEqual([]);
    expect(ctx.globalAlpha).toBe(0.8);
    traces.add(JSON.stringify(draws));
  }
  expect(traces.size).toBe(kinds.length);
});

test('unknown and wire-only IDs do not touch a canvas or produce thumbnails', () => {
  const invalid = {} as CanvasRenderingContext2D;
  for (const kind of ['', 'bench', 'outdoor:lantern', '__proto__', 'constructor', 'toString']) {
    expect(paintOutdoorFurnishing(invalid, kind, 3, 8)).toBe(false);
    expect(outdoorFurnishingThumbnail(kind)).toBeNull();
  }
});

test('preview blends with caller alpha, and invalid numeric inputs do not poison the canvas', () => {
  const { ctx, alphas, scales, transforms } = brush();
  expect(
    paintOutdoorFurnishing(ctx, 'streetlamp', 30, 40, {
      preview: true,
      lit: true,
      width: -2,
      height: Infinity,
      rotation: Number.NaN,
    }),
  ).toBe(true);
  expect(alphas.every((alpha) => alpha === 0.8 * 0.48)).toBe(true);
  expect(ctx.globalAlpha).toBe(0.8);
  expect(scales.flat().every(Number.isFinite)).toBe(true);
  expect(transforms[0]).toEqual([1 / 32, 0, 0, 1 / 32, 0, 0]);
  const max = brush();
  paintOutdoorFurnishing(max.ctx, 'streetlamp', 30, 40, { width: 1e9, height: 1e9 });
  expect(max.transforms[0]).toEqual([8, 0, 0, 8, 0, 0]);
  const invalid = brush();
  expect(paintOutdoorFurnishing(invalid.ctx, 'streetlamp', Infinity, 40)).toBe(true);
  expect(invalid.draws).toEqual([]);
});

test('connectors use the full already-rotated footprint and rise toward four distinct directions', () => {
  for (const kind of ['wood-stairs', 'stone-stairs', 'ramp']) {
    const projections = new Set<string>();
    for (const rotation of [0, 1, 2, 3]) {
      const w = rotation % 2 ? 88 : 44;
      const h = rotation % 2 ? 36 : 72;
      const { ctx, draws, scales } = brush();
      paintOutdoorFurnishing(ctx, kind, 64, 100, { rotation, width: w, height: h });
      expect(scales).toEqual([[w / 32, h / 32]]);
      projections.add(JSON.stringify(draws));
    }
    expect(projections.size).toBe(4);
  }
});

test('without a DOM a thumbnail is unavailable; an empty conversion never populates the cache', () => {
  expect(outdoorFurnishingThumbnail('snack-cart')).toBeNull();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const { ctx, transforms, alphas } = brush();
  const url = 'data:image/png;base64,iVBORw0KGgo=';
  let conversions = 0;
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement() {
        return { getContext: () => ctx, toDataURL: () => (++conversions === 1 ? 'data:,' : url) };
      },
    },
  });
  try {
    expect(outdoorFurnishingThumbnail('snack-cart')).toBeNull();
    expect(outdoorFurnishingThumbnail('snack-cart')).toBe(url);
    expect(outdoorFurnishingThumbnail('snack-cart')).toBe(url);
    expect(conversions).toBe(2);
    expect(transforms[0]![0]! / transforms[0]![3]!).toBeCloseTo((44 * 2) / 36, 5);
    for (const [kind, columns, rows] of [
      ['outdoor-table', 2, 1],
      ['flower-display', 2, 1],
      ['gear-rack', 2, 1],
      ['planter-box', 2, 1],
      ['vine-arch', 2, 1],
      ['fountain', 2, 2],
      ['slide', 2, 2],
      ['sandbox', 2, 2],
    ] as const) {
      expect(outdoorFurnishingThumbnail(kind)).toBe(url);
      const transform = transforms.at(-1)!;
      expect(transform[0]! / transform[3]!).toBeCloseTo((44 * columns) / (36 * rows), 5);
    }
    expect(alphas.every((alpha) => alpha === 0.8)).toBe(true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
