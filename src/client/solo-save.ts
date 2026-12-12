import { z } from 'zod';
import { groundSchema } from '../shared/gardening';
import { mapRecipeSchema } from '../shared/map-recipe';
import { pocketSchema } from '../shared/pocket';
import { soloKey, type WorldLibrary } from './world-library';

// Missing fields have legacy defaults. A present but unreadable field is not an empty island.
const count = z.number().int().nonnegative().optional();
const soloData = z.looseObject({
  name: z.string().optional(),
  map: mapRecipeSchema.optional(),
  ground: groundSchema.optional(),
  pocket: pocketSchema.optional(),
  xp: z.unknown().optional(), // loadGrowth repairs legacy growth fields independently.
  coins: count,
  harvest: count,
  fruit: count,
  fish: count,
});

export const SAVE_CONFLICT = '저장본이 바뀌어 덮어쓰지 않았어요. 월드 목록에서 다시 열어 주세요.';

export type SoloSave = NonNullable<ReturnType<typeof readSolo>>['save'];

export function readSolo(id: string, mode: 'create' | 'resume' | 'fixture') {
  const key = soloKey(id);
  try {
    let previous = localStorage.getItem(key);
    if (previous === null ? mode === 'resume' : mode === 'create') return null;
    const data = soloData.parse(previous === null ? {} : JSON.parse(previous));
    if (previous !== null && !Object.keys(data).length) return null;
    let indexed = false;
    return {
      data,
      save(state: unknown, title: string, library: WorldLibrary): string {
        try {
          // Don't replace a newer copy (including a save removed in another window).
          if (localStorage.getItem(key) !== previous) {
            return SAVE_CONFLICT;
          }
          const next = JSON.stringify(state);
          if (next !== previous) localStorage.setItem(key, next);
          previous = next;
          // Never publish a row before its contents exist. Retry a failed index write on the next save.
          indexed ||= library.remember({ mode: 'solo', id, title });
          if (!indexed) return '월드 목록을 저장하지 못했어요. 이 창을 닫기 전에 저장 공간과 권한을 확인해 주세요.';
          return '';
        } catch {
          return '마을을 저장하지 못했어요. 이 창을 닫기 전에 저장 공간과 권한을 확인해 주세요.';
        }
      },
    };
  } catch {
    return null;
  }
}
