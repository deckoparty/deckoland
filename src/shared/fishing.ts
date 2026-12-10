import { z } from 'zod';
import type { Point } from './map';
import { legacyWalkable, type Walkable } from './walkable';

export const CAST_RANGE = 90;
export const BITE_WAIT = 1900;
export const BITE_WINDOW = 2100;
export const fishingSchema = z.object({ x: z.number(), y: z.number(), biteAt: z.number(), until: z.number() });
export type Fishing = z.infer<typeof fishingSchema>;

export function canCast(from: Point, to: Point, { clear, isWater }: Walkable = legacyWalkable): boolean {
  return (
    Number.isFinite(to.x) &&
    Number.isFinite(to.y) &&
    clear(from.x, from.y) &&
    isWater(to.x, to.y) &&
    Math.hypot(from.x - to.x, from.y - to.y) <= CAST_RANGE
  );
}

export function castLine(from: Point, to: Point, now: number, walking?: Walkable): Fishing | null {
  if (!canCast(from, to, walking)) return null;
  const biteAt = now + BITE_WAIT + Math.round(Math.abs(to.x * 3 + to.y * 7) % 650);
  return { x: to.x, y: to.y, biteAt, until: biteAt + BITE_WINDOW };
}

export function reelLine(from: Point, line: Fishing, now: number, walking?: Walkable): boolean {
  return canCast(from, line, walking) && now >= line.biteAt && now <= line.until;
}
