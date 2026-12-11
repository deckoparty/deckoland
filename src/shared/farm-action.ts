import {
  CROPS,
  emptyFarm,
  emptyFarmPocket,
  type FarmWeather,
  farmStatus,
  isCropId,
  MAX_FARM_OBJECTS,
  sprinklerNeighbors,
  stampCrop,
} from './farming';
import { type Garden, type GroundState, outdoorAt, REACH } from './gardening';
import { cellAt, cellCenter } from './grid';
import type { Pocket } from './pocket';
import { islandDay, islandSeason } from './seasons';
import type { Point } from './village';

const FARM_OPS = ['sow', 'water', 'reap', 'discard', 'place-sprinkler', 'lift-sprinkler'] as const;
export type FarmOp = (typeof FARM_OPS)[number];
export const isFarmOp = (value: unknown): value is FarmOp => FARM_OPS.some((op) => value === op);
export type FarmResult = { ok: true; message: string } | { ok: false; message: string };

export function farmAction(
  garden: Garden,
  ground: GroundState,
  pocket: Pocket,
  actor: Point,
  owner: number,
  now: number,
  weather: FarmWeather,
  op: unknown,
  cell: unknown,
  kind: unknown,
): FarmResult {
  const deny = (message: string): FarmResult => ({ ok: false, message });
  if (
    !isFarmOp(op) ||
    typeof cell !== 'number' ||
    !Number.isSafeInteger(cell) ||
    !garden.editableCell(cell) ||
    cellAt(cellCenter(cell)) !== cell
  )
    return deny('이 자리에서는 할 수 없어요.');
  const at = cellCenter(cell);
  if (Math.hypot(actor.x - at.x, actor.y - at.y) > REACH || !Number.isFinite(actor.x) || !Number.isFinite(actor.y))
    return deny('밭 가까이 가 주세요.');
  const previous = ground.farm ?? emptyFarm();
  const stock = pocket.farm ?? emptyFarmPocket();
  const crop = previous.crops[cell];
  const sprinkler = previous.sprinklers[cell];
  const day = islandDay(now);
  const capacity = Object.keys(previous.crops).length + Object.keys(previous.sprinklers).length;
  const done = (message: string): FarmResult => ({ ok: true, message });

  if (op === 'sow') {
    if (!isCropId(kind) || !(stock.seeds[kind] ?? 0)) return deny('가방에 씨앗이 없어요.');
    const spec = CROPS[kind];
    if (islandSeason(now) !== spec.season) return deny('이 씨앗은 지금 계절에 심을 수 없어요.');
    if (
      crop ||
      sprinkler ||
      outdoorAt(ground, cell) ||
      garden.objectAt(ground, cell) ||
      garden.rockAt(ground, cell) ||
      garden.groundKind(ground, cell, now) !== 'soil'
    )
      return deny('괭이로 일군 빈 밭에 심어 주세요.');
    if (capacity >= MAX_FARM_OBJECTS) return deny('마을에 더 심을 자리가 없어요.');
    const seeds = { ...stock.seeds, [kind]: (stock.seeds[kind] ?? 0) - 1 };
    if (!seeds[kind]) delete seeds[kind];
    ground.farm = { ...previous, crops: { ...previous.crops, [cell]: { id: kind, owner, through: day, growth: 0 } } };
    pocket.farm = { ...stock, seeds };
    return done(`${spec.name} 씨앗을 심었어요.`);
  }
  if (op === 'place-sprinkler') {
    if (!stock.sprinklers) return deny('가방에 스프링클러가 없어요.');
    if (
      crop ||
      sprinkler ||
      outdoorAt(ground, cell) ||
      garden.objectAt(ground, cell) ||
      garden.rockAt(ground, cell) ||
      !['soil', 'grass', 'path'].includes(garden.groundKind(ground, cell, now))
    )
      return deny('작물이 없는 마른 땅에 놓아 주세요.');
    if (capacity >= MAX_FARM_OBJECTS) return deny('마을에 더 놓을 자리가 없어요.');
    if (!Number.isInteger(owner) || owner < 0 || owner > 5) return deny('내 마을 주민을 확인해 주세요.');
    ground.farm = { ...previous, sprinklers: { ...previous.sprinklers, [cell]: { start: day, owner } } };
    pocket.farm = { ...stock, sprinklers: stock.sprinklers - 1 };
    return done('스프링클러를 놓았어요. 주위 여덟 칸에 물을 줘요.');
  }
  if (op === 'lift-sprinkler') {
    if (!sprinkler) return deny('이 자리에 스프링클러가 없어요.');
    if (owner !== sprinkler.owner) return deny('놓아 둔 주민만 거둘 수 있어요.');
    if (stock.sprinklers >= 99) return deny('가방에 더 넣을 자리가 없어요.');
    const next = { crops: { ...previous.crops }, sprinklers: { ...previous.sprinklers } };
    for (const index of sprinklerNeighbors(cell)) stampCrop(next, index, now, weather, sprinkler.start <= day);
    delete next.sprinklers[cell];
    ground.farm = next;
    pocket.farm = { ...stock, sprinklers: stock.sprinklers + 1 };
    return done('스프링클러를 거뒀어요.');
  }
  if (!crop) return deny('이 자리에 심은 작물이 없어요.');
  if (op === 'discard' && crop.owner !== owner) return deny('심어 둔 주민만 밭을 비울 수 있어요.');
  const spec = CROPS[crop.id];
  const progress = farmStatus(previous, cell, now, weather)!;
  if (op === 'water') {
    if (!stock.can) return deny('물을 주려면 물뿌리개가 필요해요.');
    if (progress.ready) return deny('이미 다 자랐어요. 수확해 보세요.');
    if (progress.dormant) return deny('작물이 제철을 기다리고 있어요.');
    if (progress.watered) return deny('오늘은 이미 물을 충분히 먹었어요.');
    const next = { ...previous, crops: { ...previous.crops } };
    stampCrop(next, cell, now, weather, true);
    ground.farm = next;
    return done('물을 주었어요. 날이 바뀌면 한 단계 자라요.');
  }
  if (op === 'reap') {
    if (!progress.ready) return deny('아직 다 자라지 않았어요.');
    if ((stock.produce[crop.id] ?? 0) >= 99) return deny('가방에 더 넣을 자리가 없어요.');
    pocket.farm = { ...stock, produce: { ...stock.produce, [crop.id]: (stock.produce[crop.id] ?? 0) + 1 } };
  }
  const crops = { ...previous.crops };
  delete crops[cell];
  ground.farm = { ...previous, crops };
  return done(op === 'reap' ? `${spec.name} 수확을 마쳤어요.` : '작물이 있던 밭을 비웠어요.');
}
