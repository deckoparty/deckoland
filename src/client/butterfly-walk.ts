import type { Point } from '../shared/map';
import { distance } from './world';

export const WINGS = [
  { place: 'farm', name: '유채나비', wing: '#ffd253', edge: '#a25228', mark: '#fffbcb' },
  { place: 'trail', name: '꽃잎나비', wing: '#ff8a9b', edge: '#943950', mark: '#fff3cf' },
  { place: 'south', name: '물결나비', wing: '#86e4e7', edge: '#488f9c', mark: '#f4fff6' },
] as const;

export const LANDING_SECONDS = 1.6;
export const MEET_RADIUS = 88;
const ALL = (1 << WINGS.length) - 1;

export type WalkPage = { met: number; homeDay: number | null };
type Entry = { day: number; feet: Point; places: Record<string, Point>; still: boolean; dt: number };

/** A personal field journal. No currency, server actions, timestamps of work or saved positions.
 * A day change offers a fresh walk only after the trio made it home. Never time out a partial walk. */
export class ButterflyWalk {
  page: WalkPage = { met: 0, homeDay: null };
  waiting = -1;
  progress = 0;
  lastArrival = -Infinity;
  lastGuest = -1;

  get finished(): boolean {
    return this.page.homeDay !== null;
  }
  get together(): boolean {
    return this.page.met === ALL;
  }
  has(index: number): boolean {
    return !!(this.page.met & (1 << index));
  }

  restore(data: Record<string, unknown>): void {
    const { met, homeDay } = data;
    this.page = {
      met: typeof met === 'number' && Number.isInteger(met) && met >= 0 && met <= ALL ? met : 0,
      homeDay: met === ALL && typeof homeDay === 'number' && Number.isSafeInteger(homeDay) ? homeDay : null,
    };
    this.lastArrival = -Infinity;
    this.lastGuest = -1;
    this.pause();
  }

  pause(): void {
    this.waiting = -1;
    this.progress = 0;
  }

  step({ day, feet, places, still, dt }: Entry, time: number): 'home' | 'new' | 'met' | null {
    if (this.page.homeDay !== null) {
      if (day <= this.page.homeDay) return null;
      this.restore({});
      return 'new';
    }
    if (this.together) {
      if (distance(feet, places.home!) > 46) return null;
      this.page.homeDay = day;
      this.lastGuest = -1;
      this.lastArrival = time;
      return 'home';
    }
    const nearby = WINGS.findIndex(({ place }, i) => !this.has(i) && distance(feet, places[place]!) < MEET_RADIUS);
    if (nearby !== this.waiting || !still) this.progress = 0;
    this.waiting = nearby;
    if (!still || nearby < 0) return null;
    this.progress = Math.min(1, this.progress + dt / LANDING_SECONDS);
    if (this.progress < 1) return null;
    this.page.met |= 1 << nearby;
    this.lastArrival = time;
    this.lastGuest = nearby;
    this.pause();
    return 'met';
  }
}
