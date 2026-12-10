import type { Point, Rect } from '../../shared/map';

// Render-only sea beyond the playable map; collision, fishing and the map UI keep their own bounds.
export const CAMERA_SEA_MARGIN = 136;

function damp(from: number, to: number, rate: number, dt: number): number {
  return from + (to - from) * -Math.expm1(-rate * dt);
}

/** Ease into the coast at unit slope, then trade camera speed for a little more sea. */
function coastalOrigin(aim: number, min: number, size: number, span: number): number {
  const travel = size - span;
  if (travel <= 0) return min + travel / 2;
  const bleed = Math.min(CAMERA_SEA_MARGIN, span * 0.18, travel * 0.5);
  const shoulder = bleed * 0.35;
  const lo = min + shoulder;
  const hi = min + travel - shoulder;
  const reach = bleed + shoulder;
  const ease = (d: number) => (reach * d) / (reach + d);
  if (aim < lo) return lo - ease(lo - aim);
  if (aim > hi) return hi + ease(aim - hi);
  return aim;
}

export class VillageCamera {
  private tracked: Point;
  private lead: Point = { x: 0, y: 0 };
  private fishView: Point = { x: 0, y: 0 };
  private fishMix = 0;
  focusMix = 0;

  constructor(
    private readonly bounds: Rect,
    player: Point,
  ) {
    this.tracked = { ...player };
  }

  step(player: Point, travel: Point, dt: number, indoors: boolean, snap: boolean, fishing: Point | null = null): void {
    const focus = Number(indoors);
    if (snap) {
      this.tracked = { ...player };
      this.lead = { x: 0, y: 0 };
      this.focusMix = focus;
      this.fishView = { x: 0, y: 0 };
      this.fishMix = 0;
      return;
    }

    const hooked = !indoors && fishing;
    this.fishMix = damp(this.fishMix, Number(!!hooked), 4.6, dt);
    this.fishView.x = damp(this.fishView.x, hooked ? (hooked.x - player.x) * 0.39 : 0, 5.4, dt);
    this.fishView.y = damp(this.fishView.y, hooked ? (hooked.y - player.y) * 0.37 - 5 : 0, 5.4, dt);
    const distance = Math.hypot(travel.x, travel.y);
    // Use actual displacement, not the requested velocity: don't pan into a wall or the sea.
    const predict = dt > 0 && distance > 0 && !indoors ? Math.min(0.28 / dt, 52 / distance) : 0;
    this.lead.x = damp(this.lead.x, travel.x * predict, 7, dt);
    this.lead.y = damp(this.lead.y, travel.y * predict, 7, dt);
    this.tracked.x = damp(this.tracked.x, player.x, 10, dt);
    this.tracked.y = damp(this.tracked.y, player.y, 10, dt);
    this.focusMix = damp(this.focusMix, focus, 6, dt);
    if (Math.abs(focus - this.focusMix) < 0.002) this.focusMix = focus;
  }

  frame(vw: number, vh: number, room: Point, closeOutdoors = false): { cam: Point; scale: number } {
    const { x, y, w, h } = this.bounds;
    const original = Math.max(vh / h, vw / w, Math.min(1.22, Math.max(0.77, vw / 1410)));
    const rest = closeOutdoors ? Math.max(original, Math.min(1.43, Math.max(0.91, vw / 1040))) : original;
    const close = Math.min(3.1, Math.max(original * 1.65, Math.min(vw / (214 * 1.45), vh / (228 * 1.53))));
    const mix = this.focusMix;
    const outdoor = rest * (1 + 0.065 * this.fishMix);
    const scale = outdoor + (Math.max(close, rest) - outdoor) * mix;
    const width = vw / scale;
    const height = vh / scale;
    const limit = Math.min(width, height) * 0.12;
    const lead = Math.hypot(this.lead.x, this.lead.y);
    const trim = lead > limit ? limit / lead : 1;
    // Blend the world anchor and zoom together, then project to the viewport. Smoothing the
    // top-left instead would drag the room across the screen while its visible area changes.
    const cx = (this.tracked.x + this.lead.x * trim + this.fishView.x) * (1 - mix) + room.x * mix;
    const cy = (this.tracked.y + this.lead.y * trim + this.fishView.y) * (1 - mix) + room.y * mix;
    return {
      cam: {
        x: coastalOrigin(cx - width * 0.5, x, w, width),
        y: coastalOrigin(cy - height * (0.57 - 0.08 * mix), y, h, height),
      },
      scale,
    };
  }
}
