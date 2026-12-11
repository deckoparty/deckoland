import { expect, test } from 'bun:test';
import {
  HOUSE_SHAPES,
  type HouseShape,
  houseRoof,
  houseShape,
  paintAHouse,
  paintARoofSnow,
  paintAShop,
} from '../../src/client/render/a-house';
import { createProfile, emptySpace, worldState } from '../../src/server/rules';
import { houseBox } from '../../src/shared/island';
import { villageMap } from '../../src/shared/village';

type Vertex = [number, number];

// Sample the solid regions of the actual Canvas paths, without requiring a browser in the unit suite.
class Fills {
  private readonly fills: { path: Vertex[]; ink: string | undefined }[] = [];
  private path: Vertex[] = [];
  fillStyle = '';
  globalCompositeOperation = 'source-over';

  context = this as unknown as CanvasRenderingContext2D;

  scale() {}
  save() {}
  restore() {}
  closePath() {}
  fillText() {}

  beginPath() {
    this.path = [];
  }

  moveTo(x: number, y: number) {
    this.path.push([x, y]);
  }

  lineTo(x: number, y: number) {
    this.path.push([x, y]);
  }

  fill() {
    if (this.fillStyle.length === 7) {
      this.fills.push({
        path: this.path,
        ink: this.globalCompositeOperation === 'destination-out' ? undefined : this.fillStyle,
      });
    }
  }

  fillRect(x: number, y: number, w: number, h: number) {
    this.path = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    this.fill();
  }

  inkAt(x: number, y: number): string | undefined {
    for (let i = this.fills.length - 1; i >= 0; i--) {
      const { path, ink } = this.fills[i]!;
      let inside = false;
      for (let a = 0, b = path.length - 1; a < path.length; b = a++) {
        const [ax, ay] = path[a]!;
        const [bx, by] = path[b]!;
        if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
      }
      if (inside) return ink;
    }
  }
}

const STAMP = { w: 190, h: 150 };
const ROOF = ['#65746b', '#4d5d58'] as const;
const CORAL = ['#a77761', '#816054'] as const;
const start = villageMap.homes[0]!.door;
const box = houseBox(start);
const doorMix = (start.x - box.x) / box.w;
const doorX = doorMix * STAMP.w;

function facade(shape: HouseShape, colors: readonly [string, string] = ROOF) {
  const fills = new Fills();
  paintAHouse(fills.context, STAMP.w, STAMP.h, colors, shape, doorMix);
  return fills;
}

function profile(fills: Fills) {
  const top: number[] = [];
  for (let x = 27.5; x < 168; x += 7) {
    let y = 6.5;
    while (y < 90 && !fills.inkAt(x, y)) y += 2;
    top.push(y);
  }
  return top.join(',');
}

test('unset and unknown shapes use the gable default without overriding saved shapes', () => {
  expect(houseShape()).toBe('gable');
  expect(houseShape('unknown' as HouseShape)).toBe('gable');
  for (const shape of HOUSE_SHAPES) expect(houseShape(shape)).toBe(shape);
  expect(villageMap.homes.map(({ slot }) => houseShape(undefined, slot))).toEqual([
    'gable',
    'shed',
    'split',
    'porch',
    'gable',
    'shed',
  ]);
});

test('original keeps legacy lot colors unless a new starter shape was chosen', () => {
  expect(villageMap.homes.map(({ slot }) => houseRoof(slot, 'original'))).toEqual([
    'original',
    'mint',
    'coral',
    'blue',
    'blue',
    'original',
  ]);
  expect(houseRoof(1, 'original', 'shed')).toBe('blue');
  expect(houseRoof(3, undefined, 'porch')).toBe('original');
  expect(houseRoof(3, 'unknown')).toBe('blue');
  for (const shape of HOUSE_SHAPES) {
    expect(houseRoof(1, 'plum', shape)).toBe('plum');
  }
});

test('standalone cards without a map use the same right-offset entrance', () => {
  const fills = new Fills();
  paintAHouse(fills.context, STAMP.w, STAMP.h, ROOF, 'porch');
  const center = STAMP.w * 0.68;
  for (const dx of [-19.5, 0, 19.5]) expect(fills.inkAt(center + dx, 141)).toBeTruthy();
  for (const dx of [-20.5, 20.5]) expect(fills.inkAt(center + dx, 141)).toBeUndefined();
});

test('same-color houses have distinct outlines and keep the same map-centered opening and tread', () => {
  const profiles = new Set<string>();
  for (const shape of HOUSE_SHAPES) {
    const home = facade(shape);
    const recolored = facade(shape, CORAL);
    const outline = profile(home);
    expect(profile(recolored)).toBe(outline);
    profiles.add(outline);

    for (const art of [home, recolored]) {
      expect(art.inkAt(doorX, 88)).toBeTruthy();
      expect(art.inkAt(doorX - 17, 113)).toBe(art.inkAt(doorX + 17, 113));
      expect(art.inkAt(doorX, 113)).not.toBe(art.inkAt(doorX - 17, 113));
      for (const dx of [-19, 0, 19]) expect(art.inkAt(doorX + dx, 141)).toBeTruthy();
      for (const dx of [-21, 21]) expect(art.inkAt(doorX + dx, 141)).toBeUndefined();
    }
  }
  expect(profiles.size).toBe(HOUSE_SHAPES.length);
});

test('every home and the shop have grounded snow caps that follow their own silhouettes', () => {
  const profiles = new Set<string>();
  for (const shape of [...HOUSE_SHAPES, 'shop'] as const) {
    const clear = shape === 'shop' ? new Fills() : facade(shape);
    if (shape === 'shop') paintAShop(clear.context, STAMP.w, STAMP.h, ROOF, 0.44);
    const snow = new Fills();
    paintARoofSnow(snow.context, STAMP.w, STAMP.h, shape);
    profiles.add(profile(snow));
    let coverage = 0;
    for (let y = 10.5; y < STAMP.h; y += 3) {
      for (let x = 0.5; x < STAMP.w; x += 3) {
        if (!snow.inkAt(x, y)) continue;
        if (y >= 80 || !clear.inkAt(x, y)) throw new Error(`Floating or low snow on ${shape} at ${x},${y}`);
        coverage++;
      }
    }
    expect(coverage).toBeGreaterThan(60);
  }
  expect(profiles.size).toBe(HOUSE_SHAPES.length + 1);
});

test('a historical human in a nonzero lot still has its original facade and selected roof', () => {
  const space = emptySpace();
  const resident = createProfile('existing-resident', 2, '예전 주민');
  resident.roof = 'mint';
  space.profiles.push(resident);
  const [home] = worldState(space, 0).homes;
  expect(home).not.toHaveProperty('homeStyle');
  expect(houseShape(home!.homeStyle, home!.slot)).toBe('split');
  expect(houseRoof(home!.slot, home!.roof, home!.homeStyle)).toBe('mint');
  // The same lot with a recorded new default is a gable, not the historical fallback.
  resident.homeStyle = 'gable';
  const [newHome] = worldState(space, 0).homes;
  expect(houseShape(newHome!.homeStyle, newHome!.slot)).toBe('gable');
  expect(houseRoof(newHome!.slot, newHome!.roof, newHome!.homeStyle)).toBe('mint');
});
