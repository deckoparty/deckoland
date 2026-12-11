import { CAST_FLIGHT, type Fishing, fishingPhase } from '../../shared/fishing';
import type { Point } from '../../shared/map';

export type Reel = { line: Fishing; caught: boolean; at: number };
const WINDUP = 0.25;
const REEL_FLIGHT = 0.57;
export const unitProgress = (t: number) => Math.min(1, Math.max(0, t));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (p: number) => p * p * (3 - 2 * p);

function aim(from: Point, to: Point): Point {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const distance = Math.hypot(x, y);
  return distance > 0.25 ? { x: x / distance, y: y / distance } : { x: 0, y: 1 };
}

export interface AnglingPose {
  direction: Point;
  grip: Point;
  butt: Point;
  bend: Point;
  tip: Point;
  float: Point | null;
  eye: Point | null;
  phase: ReturnType<typeof fishingPhase>;
  casting: boolean;
  flying: boolean;
  reelAge: number;
  reelProgress: number;
  catchPoint: Point | null;
  lean: number;
}

export function anglingPose(
  player: Point,
  heading: Point,
  line: Fishing | null,
  reel: Reel | undefined,
  now: number,
  time: number,
  quiet: boolean,
): AnglingPose {
  const reelAge = reel ? time - reel.at : Infinity;
  const showingReel = reelAge >= 0 && reelAge < 1.35;
  const target = line ??
    (showingReel ? reel?.line : undefined) ?? {
      x: player.x + heading.x * 30,
      y: player.y + heading.y * 30,
    };
  const direction = aim(player, target);
  const phase = line ? fishingPhase(line, now) : 'wait';
  const casting = !quiet && phase === 'cast';
  const q = casting ? unitProgress((now - (line?.castAt ?? now)) / CAST_FLIGHT) : 1;
  const wind = casting && q < WINDUP ? ease(q / WINDUP) : 0;
  const fling = casting && q >= WINDUP ? unitProgress((q - WINDUP) / (1 - WINDUP)) : 1;
  const recoil = showingReel && !line && !quiet ? Math.sin(Math.PI * unitProgress(reelAge / 0.48)) : 0;
  const release = casting && q >= WINDUP ? Math.exp(-fling * 7) : 0;
  const follow = casting && q >= WINDUP ? Math.sin(fling * Math.PI) : 0;
  // World directions project onto the same grip: depth changes reach and lift,
  // not which side of the Decko's body the tool seems to originate from.
  const depthFacing = 1 - Math.abs(direction.x);
  const grip = {
    x: player.x + direction.x * 12 + depthFacing * 5.5,
    y: player.y - 17 + direction.y * 3,
  };
  const reach = 37 - wind * 60 - release * 60 + follow * 12 - recoil * 16;
  const restingLift = 24 + Math.max(0, direction.y) * 9;
  const lift = restingLift + wind * 23 + release * 23 - follow * 7 + recoil * 20;
  // A little outward elbow room keeps a north/south cast readable from above.
  const side = depthFacing * 6.2;
  const tip = { x: grip.x + direction.x * reach + side, y: grip.y + direction.y * reach * 0.62 - lift };
  const bend = {
    x: grip.x + direction.x * reach * 0.58 + side * 0.64,
    y: grip.y + direction.y * reach * 0.34 - lift * 0.7 + follow * 7 + recoil * 4,
  };
  const butt = { x: grip.x - direction.x * 6, y: grip.y + 4 - direction.y * 3 };
  let float: Point | null = null;
  const reelProgress = quiet ? 1 : unitProgress(reelAge / REEL_FLIGHT);
  const flying = casting && q >= WINDUP;
  if (line) {
    const waterY =
      phase === 'bite'
        ? line.y + (quiet ? 3.5 : 3.5 + Math.sin(time * 23) * 0.9)
        : phase === 'nibble'
          ? line.y + (quiet ? 0.9 : 0.9 + Math.sin(time * 19) * 0.55)
          : line.y + (quiet || phase === 'gone' || casting ? 0 : Math.sin(time * 4) * 0.54);
    if (casting && q < WINDUP) float = { x: tip.x + direction.x * 3, y: tip.y + 8 };
    else if (flying) {
      // Leave from the exact eye position at release, independently of the
      // subsequent moving/bending rod tip. Land at the actual water target.
      const releaseX = grip.x + direction.x * (-23 + 3) + side;
      const releaseY = grip.y + direction.y * -23 * 0.62 - restingLift - 23 + 8;
      float = {
        x: mix(releaseX, line.x, fling),
        y: mix(releaseY, waterY, fling) - Math.sin(fling * Math.PI) * 28,
      };
    } else float = { x: line.x, y: waterY };
  } else if (reel && showingReel && !quiet && reelProgress < 1) {
    float = {
      x: mix(reel.line.x, grip.x, reelProgress),
      y: mix(reel.line.y, grip.y - 21, reelProgress) - Math.sin(reelProgress * Math.PI) * 20,
    };
  }
  const catchPoint =
    reel?.caught && showingReel
      ? {
          x: mix(reel.line.x, player.x, reelProgress),
          y: mix(reel.line.y, player.y - 63, reelProgress) - Math.sin(reelProgress * Math.PI) * 24,
        }
      : null;
  return {
    direction,
    grip,
    butt,
    bend,
    tip,
    float,
    eye: float ? { x: float.x, y: float.y - (phase === 'bite' ? 2.7 : 4.8) } : null,
    phase,
    casting,
    flying,
    reelAge,
    reelProgress,
    catchPoint,
    lean: quiet ? 0 : -wind * 0.08 - release * 0.08 + follow * 0.1 + recoil * 0.08,
  };
}
