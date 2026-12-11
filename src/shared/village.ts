// The one village map, shared by the client renderer and the server's range checks.
import rawMap from '../../maps/village.json';
import { surroundVillage } from './island';
import { compileVillageMap, type Point, tiledMapSchema } from './map';

export type { Point };

export const villageMap = surroundVillage(compileVillageMap(tiledMapSchema.parse(rawMap)));

// The painted deck above the protected original crossing.
const BRIDGE_SHOULDER = 23;
export const BRIDGE_LANDING = {
  ...villageMap.bridge,
  y: villageMap.bridge.y - BRIDGE_SHOULDER,
  w: villageMap.bridge.w + 8,
  h: villageMap.bridge.h + BRIDGE_SHOULDER * 2,
};

export const PLOT_COUNT = villageMap.plots.length;

/** Standing spots in front of each home door (also the server's "at home" anchor). */
export const HOME_SPOTS: Point[] = villageMap.homes.map((h) => h.door);

/** Where a bought planter pot stands, for each home. */
export const POT_SPOTS: Point[] = villageMap.homes.map((h) => ({ x: h.decor.x + 18, y: h.door.y }));

function place(name: string): Point {
  const place = villageMap.places[name];
  if (!place) throw new Error(`Map has no "${name}" place`);
  return { x: place.x, y: place.y };
}

/** Server-side anchors for actions that need proximity. */
export const ACTION_PLACES = {
  farm: place('farm'),
  shop: place('shop'),
  plaza: place('plaza'),
};
