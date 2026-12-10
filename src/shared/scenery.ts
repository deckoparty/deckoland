// Ground contacts for the freestanding props in the tiled landscape. A shrub's canopy may
// be wider than its footprint; only its base blocks walking and the placement of other objects.
export interface Shrub {
  name: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export const scenery: readonly Shrub[] = [
  { name: 'home-west-shrub', x: 252, y: 345, rx: 39, ry: 16 },
  { name: 'home-east-shrub', x: 536, y: 345, rx: 32, ry: 15 },
  { name: 'village-shrub-path', x: 130, y: 480, rx: 54, ry: 21 },
  { name: 'village-shrub-farm', x: 373, y: 571, rx: 53, ry: 20 },
  { name: 'river-east-shrub', x: 1131, y: 392, rx: 47, ry: 18 },
  { name: 'plaza-southwest-shrub', x: 1040, y: 791, rx: 41, ry: 15 },
  { name: 'orchard-picnic-shrub', x: -814, y: 725, rx: 39, ry: 15 },
  { name: 'orchard-north-shrub', x: -459, y: 237, rx: 61, ry: 20 },
  { name: 'orchard-south-shrub', x: -362, y: 828, rx: 70, ry: 24 },
];

export function shrubContact(s: Shrub, x: number, y: number): number {
  return Math.hypot((x - s.x) / (s.rx + 5), (y - s.y) / (s.ry + 9));
}

export function sceneryBlocked(x: number, y: number, shrubs = scenery): boolean {
  return shrubs.some((s) => Math.hypot((x - s.x) / s.rx, (y - s.y) / s.ry) < 0.57);
}

export function brushesShrub(x: number, y: number, shrubs = scenery): boolean {
  return shrubs.some((s) => shrubContact(s, x, y) < 1);
}
