import { type Catches, castLine, collectFish, type Fishing, reelLine } from './fishing';
import { ownsToolForAction } from './gear';
import { award, type Growth } from './growth';
import type { Point } from './map';
import type { Pocket } from './pocket';
import type { Walkable } from './walkable';

export type FishingAction = { type: 'cast'; target: Point | null } | { type: 'reel' } | { type: 'cancel-fishing' };

type FishingState = Growth & { fishing: Fishing | null; fish: number; catches: Catches; pocket: Pocket };
type FishingContext = { actor: Point | null; now: number; walking: Walkable; rodRequired: boolean };

/** Applies only game state. The solo client and room server supply their own position and clock. */
export function fishingAction(
  state: FishingState,
  { actor, now, walking, rodRequired }: FishingContext,
  action: FishingAction,
): { ok: boolean; message: string } {
  if (action.type === 'cancel-fishing') {
    state.fishing = null;
    return { ok: true, message: '' };
  }
  if (rodRequired && !ownsToolForAction(state.pocket, action.type)) return { ok: false, message: '낚싯대가 필요해요.' };

  if (action.type === 'cast') {
    const line = actor && action.target ? castLine(actor, action.target, now, walking) : null;
    if (!line) return { ok: false, message: '물가에서 낚싯대를 던져야 해요.' };
    if (state.fishing && now <= state.fishing.until) return { ok: false, message: '이미 낚싯줄을 던졌어요.' };
    state.fishing = line;
    return { ok: true, message: '' };
  }

  // A reel consumes the line even if the timing or position misses the bite.
  const line = state.fishing;
  state.fishing = null;
  if (!actor || !line || !reelLine(actor, line, now, walking)) return { ok: false, message: '물고기를 놓쳤어요.' };
  const message = collectFish(state, line);
  award(state, 'fish', now);
  return { ok: true, message };
}
