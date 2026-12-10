import { expect, test } from 'bun:test';
import { arrangeBag, decodeBag, itemCount, itemTool } from '../../src/client/ui/inventory';
import { canSpend, pocketSchema, starterPocket } from '../../src/shared/pocket';
import { buyItem } from '../../src/shared/shop';

test('A island gives seeds but no free shop furniture; normalizing old saves keeps their counts', () => {
  const pocket = starterPocket(true);
  for (const key of ['saplings', 'benches', 'mats', 'flowers', 'fences', 'lanterns', 'mailboxes'] as const) {
    expect(pocket[key]).toBe(0);
  }
  expect(canSpend(pocket, 'place-fence')).toBe(false);
  const who = { coins: 8, pocket, bought: false, potted: false };
  expect(buyItem(who, 'fence', true).ok).toBe(true);
  expect(canSpend(pocket, 'place-fence')).toBe(true);
  expect(who.coins).toBe(2);
  expect(pocketSchema.parse(starterPocket()).benches).toBe(3);
});

test('purchased gear and harvest both use the same fixed bag and keep saved cells', () => {
  const state = { pocket: starterPocket(true), harvest: 2, fruit: 0, fish: 0, bought: false, potted: false };
  state.pocket.rods = 1;
  const fromSave = decodeBag(['rod', null, 'rod', 'fake', 'harvest']);
  const bag = arrangeBag(fromSave, (key) => itemCount(state, key));
  expect(bag.slice(0, 6)).toEqual(['rod', null, null, null, 'harvest', 'seeds']);
  expect(bag).toHaveLength(20);
  expect(itemTool(bag[4])).toBeNull();
  expect(itemTool(bag[0])).toBe('rod');
});
