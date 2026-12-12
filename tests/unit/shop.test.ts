import { describe, expect, test } from 'bun:test';
import { CART_PRICE } from '../../src/shared/content';
import { PET_PRICE } from '../../src/shared/pet';
import { starterPocket } from '../../src/shared/pocket';
import { buyItem, purchaseMessage, SHOP_ITEMS, stockLimit, withObject } from '../../src/shared/shop';

const shopper = (coins: number) => ({ coins, pocket: starterPocket(), bought: false, potted: false });

describe('village shop', () => {
  test('buying takes coins and fills the bag', () => {
    const who = shopper(10);
    const sale = buyItem(who, 'seeds');
    expect(sale.ok).toBe(true);
    expect(who.coins).toBe(10 - SHOP_ITEMS.find((x) => x.id === 'seeds')!.price);
    expect(who.pocket.seeds).toBe(starterPocket().seeds + 3);
  });

  test('refuses unknown goods, short coins, a second pot and a full bag', () => {
    expect(buyItem(shopper(99), 'dragon').ok).toBe(false);
    const poor = shopper(1);
    expect(buyItem(poor, 'bench').ok).toBe(false);
    expect(poor.coins).toBe(1);
    const potted = { ...shopper(99), potted: true };
    expect(buyItem(potted, 'pot').ok).toBe(false);
    const full = shopper(99);
    full.pocket.fences = 98;
    expect(buyItem(full, 'fence').ok).toBe(false);
    expect(full.coins).toBe(99);
  });

  test('shelf availability matches the last complete bundle and the shared receipt', () => {
    const who = shopper(20);
    const seeds = SHOP_ITEMS.find((item) => item.id === 'seeds')!;
    who.pocket.seeds = 96;
    expect(stockLimit(seeds, who.pocket.seeds)).toBeNull();
    expect(buyItem(who, 'seeds').ok).toBe(true);
    expect(who.pocket.seeds).toBe(99);
    expect(purchaseMessage(seeds)).toBe('씨앗 봉투를 샀어요.');
    who.pocket.seeds = 97;
    expect(stockLimit(seeds, who.pocket.seeds)).toBe('full');
    expect(buyItem(who, 'seeds').ok).toBe(false);
    expect(who.coins).toBe(16);
    expect(stockLimit(SHOP_ITEMS.find((item) => item.id === 'cart')!, 1)).toBe('owned');
  });

  test('a pot is a one-off', () => {
    const who = shopper(40);
    expect(buyItem(who, 'pot').ok).toBe(true);
    expect(who.bought).toBe(true);
    expect(buyItem(who, 'pot').ok).toBe(false);
  });

  test('a cart is bought once in either island mode and needs the full price', () => {
    for (const gearMode of [false, true]) {
      const poor = shopper(CART_PRICE - 1);
      expect(buyItem(poor, 'cart', gearMode)).toEqual({
        ok: false,
        message: `${CART_PRICE}코인이 있어야 살 수 있어요.`,
      });
      expect(poor.pocket.carts).toBe(0);
      const rider = shopper(CART_PRICE * 2);
      expect(buyItem(rider, 'cart', gearMode).ok).toBe(true);
      expect(rider.coins).toBe(CART_PRICE);
      expect(rider.pocket.carts).toBe(1);
      expect(buyItem(rider, 'cart', gearMode)).toEqual({ ok: false, message: '이미 가방에 있어요.' });
      expect(rider.coins).toBe(CART_PRICE);
    }
    expect(withObject('도토리 수레')).toBe('도토리 수레를');
  });

  test('a baby chameleon is adopted once', () => {
    const who = shopper(PET_PRICE * 2);
    expect(buyItem(who, 'chameleon').ok).toBe(true);
    expect(who.pocket.chameleons).toBe(1);
    expect(who.coins).toBe(PET_PRICE);
    expect(buyItem(who, 'chameleon')).toEqual({ ok: false, message: '이미 가방에 있어요.' });
  });

  test('object particle follows the last syllable', () => {
    expect(withObject('화분')).toBe('화분을');
    expect(withObject('씨앗 봉투')).toBe('씨앗 봉투를');
  });
});
