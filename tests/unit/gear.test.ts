import { expect, test } from 'bun:test';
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
