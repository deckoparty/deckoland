import { describe, expect, test } from 'bun:test';
import { cellAt, cellCenter } from '../../src/shared/grid';
import {
  changeOutdoorStock,
  loadOutdoorStock,
  OUTDOOR_CATALOG,
  OUTDOOR_GROUPS,
  OUTDOOR_IDS,
  type OutdoorPlacement,
  outdoorConnectorTarget,
  outdoorFootprint,
  outdoorFromKey,
  outdoorKey,
  outdoorPlacementCells,
  outdoorPlacementIssue,
  outdoorSpec,
  purchaseOutdoor,
  reclaimOutdoor,
} from '../../src/shared/outdoor-catalog';

const anchor = cellAt({ x: 0, y: 0 });
const placement: OutdoorPlacement = { id: 'cliff-rail', anchor, rotation: 0, ownerId: 'owner' };

describe('outdoor catalog', () => {
  test('lists 33 distinct purchases in six groups, without legacy inventory IDs', () => {
    expect(OUTDOOR_IDS.length).toBe(33);
    expect(new Set(OUTDOOR_IDS).size).toBe(33);
    expect(OUTDOOR_GROUPS.map(([group]) => OUTDOOR_CATALOG.filter((x) => x.group === group).length)).toEqual([
      6, 6, 5, 6, 5, 5,
    ]);
    expect(OUTDOOR_CATALOG.every(({ price, name }) => price > 0 && Number.isInteger(price) && name.length > 0)).toBe(
      true,
    );
    expect(outdoorFromKey('lantern')).toBeUndefined();
    expect(outdoorFromKey(outdoorKey('lantern'))).toBe('lantern');
    expect(outdoorFromKey('outdoor:constructor')).toBeUndefined();
    expect(outdoorSpec('bench')).toBeUndefined();
  });

  test('loads empty legacy stock and accepts only known bounded integer counts', () => {
    expect(loadOutdoorStock(undefined)).toEqual({});
    expect(loadOutdoorStock({ lantern: 2, hammock: 1.5, fountain: 101, unknown: 7, grille: -1 })).toEqual({
      lantern: 2,
    });
    expect(loadOutdoorStock(Object.create({ lantern: 2 }))).toEqual({});
  });

  test('buy, use, and recover a piece without minting coins or granting inventory', () => {
    expect(purchaseOutdoor(31, {}, 'cliff-rail')).toBeUndefined();
    expect(purchaseOutdoor(500, { 'cliff-rail': 99 }, 'cliff-rail')).toBeUndefined();
    expect(purchaseOutdoor(500, {}, 'toString')).toBeUndefined();
    const bought = purchaseOutdoor(100, {}, 'cliff-rail')!;
    expect(bought).toEqual({ coins: 68, stock: { 'cliff-rail': 1 } });
    expect(changeOutdoorStock(bought.stock, 'cliff-rail', -1)).toEqual({});
    expect(changeOutdoorStock({}, 'cliff-rail', -1)).toBeUndefined();
    expect(reclaimOutdoor({}, placement, 'guest')).toBeUndefined();
    expect(reclaimOutdoor({ 'cliff-rail': 99 }, placement, 'owner')).toBeUndefined();
    expect(reclaimOutdoor({}, placement, 'owner')).toEqual({ 'cliff-rail': 1 });
  });

  test('rotation checks each cell and crosses encoded seams without wrapping', () => {
    const west = cellAt({ x: -1255, y: 0 });
    const east = cellAt({ x: -1254, y: 0 });
    const spec = outdoorSpec('cliff-rail')!;
    expect(outdoorFootprint(spec, west, 0)).toEqual([west, east]);
    expect(outdoorFootprint(spec, west, 1)?.map((id) => cellCenter(id).x)).toEqual([-1276, -1276]);
    const last = cellAt({ x: 1690, y: 15 });
    expect(outdoorFootprint(spec, last, 0)).toBeUndefined();
    expect(outdoorFootprint(spec, -1, 0)).toBeUndefined();
    expect(outdoorFootprint(spec, 3500, 0)).toBeUndefined();
  });

  test('connectors reserve two landings without treating them as solid', () => {
    const high = outdoorConnectorTarget(anchor, 0)!;
    const stair: OutdoorPlacement = { ...placement, id: 'stone-stairs' };
    expect(outdoorPlacementCells(stair)).toEqual([anchor, high]);
    expect(outdoorSpec(stair.id)?.blocking).toBe(false);
    expect(outdoorPlacementIssue(stair, { editable: () => true, occupied: () => false })).toBe('not-a-connector');
    expect(
      outdoorPlacementIssue(stair, {
        editable: () => true,
        occupied: () => false,
        connector: (a, b) => a === anchor && b === high,
      }),
    ).toBeUndefined();
    expect(
      outdoorPlacementIssue(stair, { editable: () => true, occupied: (cell) => cell === high, connector: () => true }),
    ).toBe('occupied');
  });

  test('fishing platforms may only be placed near water on valid, clear cells', () => {
    const platform: OutdoorPlacement = { ...placement, id: 'fishing-platform' };
    expect(outdoorPlacementIssue(platform, { editable: () => true, occupied: () => false })).toBe('not-near-water');
    expect(
      outdoorPlacementIssue(platform, { editable: () => false, occupied: () => false, nearWater: () => true }),
    ).toBe('blocked');
    expect(
      outdoorPlacementIssue(platform, {
        editable: () => true,
        occupied: () => false,
        nearWater: (id) => id === anchor,
      }),
    ).toBeUndefined();
  });
});
