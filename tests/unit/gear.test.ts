import { expect, test } from 'bun:test';
import { putGearInSlot, readGearSlots } from '../../src/client/ui/quick-slots';
import { ownsTool, ownsToolForAction } from '../../src/shared/gear';
import { starterPocket } from '../../src/shared/pocket';
import { buyItem } from '../../src/shared/shop';

test('a new A island has empty equipment, buys real tools once, and pays no cost before approval', () => {
  const player = { pocket: starterPocket(), coins: 8, bought: false, potted: false };
  expect(ownsToolForAction(player.pocket, 'till')).toBe(false);
  expect(ownsToolForAction(player.pocket, 'cast')).toBe(false);
  expect(ownsToolForAction(player.pocket, 'lay')).toBe(false);
  expect(ownsToolForAction(player.pocket, 'fruit')).toBe(true);
  expect(buyItem(player, 'rod').ok).toBe(false);
  expect(buyItem(player, 'rod', true).ok).toBe(true);
  expect(buyItem(player, 'rod', true).ok).toBe(false);
  expect(ownsTool(player.pocket, 'rod')).toBe(true);
  expect(buyItem(player, 'hoe', true).ok).toBe(false);
  expect(player.coins).toBe(3);
  expect(buyItem(player, 'path-kit', true).ok).toBe(true);
  expect(ownsToolForAction(player.pocket, 'lift')).toBe(true);
  expect(player.coins).toBe(0);
});

test('quick slots start blank, sanitize saved values and let the player replace or move any item', () => {
  const base = readGearSlots(undefined);
  expect(base).toEqual([null, null, null, null]);
  const assigned = putGearInSlot(base, 2, 'rod');
  expect(assigned).toEqual([null, null, 'rod', null]);
  expect(putGearInSlot(assigned, 0, 'rod')).toEqual(['rod', null, null, null]);
  expect(putGearInSlot(assigned, 2, null)).toEqual(base);
  expect(readGearSlots(['hand', 'hoe', 'hoe', 'unrecognized'])).toEqual([null, 'hoe', null, null]);
});
