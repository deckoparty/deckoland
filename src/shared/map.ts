// The subset of Tiled's JSON map format that Deckoland reads.
// `maps/village.json` is edited in Tiled (image + object layers) and validated here at load time.
import { z } from 'zod';

const numPair = z.tuple([z.number(), z.number()]);
const property = z.object({
  name: z.string(),
  type: z.string(),
  value: z.union([z.string(), z.number(), z.boolean()]),
});

const objectBase = {
  id: z.number().int(),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  visible: z.boolean().optional(),
  properties: z.array(property).default([]),
};

const pointObject = z.object({ ...objectBase, point: z.literal(true) });
const rectObject = z.object({ ...objectBase, width: z.number(), height: z.number(), ellipse: z.boolean().optional() });
const polygonObject = z.object({ ...objectBase, polygon: z.array(numPair) });
const tiledObject = z.union([pointObject, rectObject, polygonObject]);

const objectLayer = z.object({
  type: z.literal('objectgroup'),
  name: z.string(),
  visible: z.boolean().default(true),
  objects: z.array(tiledObject),
});

const imageLayer = z.object({
  type: z.literal('imagelayer'),
  name: z.string(),
  image: z.string(),
  x: z.number(),
  y: z.number(),
  visible: z.boolean().default(true),
  properties: z.array(property).default([]),
});

export const tiledMapSchema = z.object({
  type: z.literal('map'),
  width: z.number(),
  height: z.number(),
  layers: z.union([objectLayer, imageLayer]).array(),
});

export type TiledObject = z.infer<typeof tiledObject>;
type RectObject = z.infer<typeof rectObject>;
type PolygonObject = z.infer<typeof polygonObject>;

function isRectObject(object: TiledObject): object is RectObject {
  return 'width' in object;
}

function isPolygonObject(object: TiledObject): object is PolygonObject {
  return 'polygon' in object;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface Place extends Point {
  label: string;
}

export interface Home {
  slot: number;
  roof: Point[];
  door: Point;
  decor: Point;
  tag: Point;
}

export interface Room {
  slot: number;
  rect: Rect;
  cx: number;
  cy: number;
  wall: Point[];
}

export interface VillageMap {
  width: number;
  height: number;
  /** Camera and walking bounds, including the orchard west of x = 0. */
  bounds: Rect;
  images: { terrain: Point; west: Point & { fade: number } };
  /** Closed polygon of the river; horizontal slices give the left/right water edge. */
  river: Point[];
  /** The bridge deck: walkable even though it overlaps the river. */
  bridge: Rect;
  blocks: Rect[];
  roots: Circle[];
  /** Scenery faces drawn from the terrain image and depth-sorted against actors. */
  fronts: { polygon: Point[]; depth: number }[];
  homes: Home[];
  rooms: Room[];
  plots: Rect[];
  places: Record<string, Place>;
}

type Properties = z.infer<typeof property>[];

function propsOf(object: { properties: Properties }): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const p of object.properties) out[p.name] = p.value;
  return out;
}

function intProp(object: TiledObject, name: string): number {
  const value = propsOf(object)[name];
  if (typeof value !== 'number') throw new Error(`Map object "${object.name}" needs an integer property "${name}"`);
  return value;
}

function strProp(object: TiledObject, name: string): string {
  const value = propsOf(object)[name];
  if (typeof value !== 'string') throw new Error(`Map object "${object.name}" needs a string property "${name}"`);
  return value;
}

function absolutePolygon(object: TiledObject): Point[] {
  if (!isPolygonObject(object)) throw new Error(`Map object "${object.name}" must be a polygon`);
  return [{ x: object.x, y: object.y }, ...object.polygon.map(([dx, dy]) => ({ x: object.x + dx, y: object.y + dy }))];
}

function asRect(object: TiledObject): Rect {
  if (!isRectObject(object)) throw new Error(`Map object "${object.name}" must be a rectangle`);
  return { x: object.x, y: object.y, w: object.width, h: object.height };
}

function asPoint(object: TiledObject): Point {
  return { x: object.x, y: object.y };
}

function layerObjects(map: z.infer<typeof tiledMapSchema>, name: string): TiledObject[] {
  const layer = map.layers.find((l) => l.type === 'objectgroup' && l.name === name);
  if (layer?.type !== 'objectgroup') throw new Error(`Map layer "${name}" is missing`);
  return layer.objects;
}

function bySlot<T extends { slot: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.slot - b.slot);
}

/** Turns a validated Tiled map into the plain shapes the game uses. */
export function compileVillageMap(map: z.infer<typeof tiledMapSchema>): VillageMap {
  const meta = layerObjects(map, 'meta');
  const boundsObject = meta.find((o) => o.name === 'world-bounds');
  if (!boundsObject) throw new Error('Map needs a "world-bounds" rectangle in the "meta" layer');

  const terrain = map.layers.find((l) => l.type === 'imagelayer' && l.name === 'terrain');
  const west = map.layers.find((l) => l.type === 'imagelayer' && l.name === 'west');
  if (terrain?.type !== 'imagelayer') throw new Error('Map needs an image layer "terrain"');
  if (west?.type !== 'imagelayer') throw new Error('Map needs an image layer "west"');

  const water = layerObjects(map, 'water');
  const riverObject = water.find((o) => o.name === 'river');
  const bridgeObject = water.find((o) => o.name === 'bridge');
  if (!riverObject || !bridgeObject) throw new Error('Map needs "river" and "bridge" objects in the "water" layer');

  const collision = layerObjects(map, 'collision');
  const homeObjects = layerObjects(map, 'homes');
  const interiorObjects = layerObjects(map, 'interiors');

  const places: Record<string, Place> = {};
  for (const o of layerObjects(map, 'places')) places[o.name] = { x: o.x, y: o.y, label: strProp(o, 'label') };

  const home = (slot: number): Home => {
    const pick = (suffix: string) => {
      const o = homeObjects.find((candidate) => candidate.name === `home-${slot}-${suffix}`);
      if (!o) throw new Error(`Home ${slot} is missing its "${suffix}" object`);
      return o;
    };
    return {
      slot,
      roof: absolutePolygon(pick('roof')),
      door: asPoint(pick('door')),
      decor: asPoint(pick('decor')),
      tag: asPoint(pick('tag')),
    };
  };

  const room = (object: RectObject): Room => {
    const slot = intProp(object, 'slot');
    const wall = interiorObjects.find((o) => o.name === `room-${slot}-wall`);
    if (!wall) throw new Error(`Room ${slot} is missing its "wall" polygon`);
    return {
      slot,
      rect: asRect(object),
      cx: intProp(object, 'cx'),
      cy: intProp(object, 'cy'),
      wall: absolutePolygon(wall),
    };
  };

  return {
    width: map.width,
    height: map.height,
    bounds: asRect(boundsObject),
    images: {
      terrain: { x: terrain.x, y: terrain.y },
      west: { x: west.x, y: west.y, fade: Number(propsOf(west).fade ?? 64) },
    },
    river: absolutePolygon(riverObject),
    bridge: asRect(bridgeObject),
    blocks: collision
      .filter(isRectObject)
      // The meadow replaces old fences and benches. Their landmarks are not solid in this edition.
      .filter((o) => !o.ellipse && !/^block-(?:2|[6-9]|10|11)$/.test(o.name))
      .map(asRect),
    roots: collision
      .filter(isRectObject)
      .filter((o) => o.ellipse && !/^root-(?:1|2|5|10|11|13|14|18)$/.test(o.name))
      .map((o) => ({ x: o.x + o.width / 2, y: o.y + o.height / 2, r: o.width / 2 })),
    fronts: layerObjects(map, 'depth')
      .filter((o) => o.name !== 'front-1')
      .map((o) => ({ polygon: absolutePolygon(o), depth: intProp(o, 'depth') })),
    homes: bySlot(homeObjects.filter((o) => o.name.endsWith('-roof')).map((o) => home(intProp(o, 'slot')))),
    rooms: bySlot(
      interiorObjects
        .filter(isRectObject)
        .filter((o) => /^room-\d+$/.test(o.name))
        .map(room),
    ),
    plots: layerObjects(map, 'farm')
      .map((o) => ({ index: intProp(o, 'index'), rect: asRect(o) }))
      .sort((a, b) => a.index - b.index)
      .map((p) => p.rect),
    places,
  };
}

export function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}
