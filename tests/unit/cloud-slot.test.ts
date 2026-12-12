import { expect, spyOn, test } from 'bun:test';
import { CloudSlot } from '../../src/client/cloud-slot';
import { SAVE_CONFLICT } from '../../src/client/solo-save';
import { newGrowth } from '../../src/shared/growth';
import { starterPocket } from '../../src/shared/pocket';

const profile = () => ({
  name: '콩이',
  kind: 'red',
  color: '',
  accessory: 'none',
  roof: 'mint',
  decor: 'pot',
  ...newGrowth(),
  harvest: 0,
  fruit: 2,
  coins: 100,
  fish: 0,
  catches: {},
  potted: false,
  bought: false,
  ground: { cells: {}, objects: {} },
  pocket: starterPocket(),
});

test('a slow account write coalesces subsequent edits, but exit waits for the latest snapshot', async () => {
  const first = Promise.withResolvers<Response>();
  const spy = spyOn(globalThis, 'fetch')
    .mockReturnValueOnce(first.promise)
    .mockResolvedValue(Response.json({ revision: 2 }));
  const requests = spy.mock.calls;
  const payload = (i: number) => JSON.parse(String(requests[i]?.[1]?.body));
  try {
    const slot = new CloudSlot('scope', 'a'.repeat(32));
    const data = profile();
    slot.save(data, '초록섬');
    data.pocket.seeds = 1;
    slot.save(data, '초록섬');
    slot.save(data, '꽃섬');
    expect(requests.length).toBe(1);
    expect(payload(0).data.pocket.seeds).not.toBe(1);
    expect(slot.busy).toBe(true);
    first.resolve(Response.json({ revision: 1 }));
    await slot.flush();
    expect(requests.length).toBe(2);
    expect(payload(1)).toMatchObject({ revision: 1, title: '꽃섬', data: { pocket: { seeds: 1 } } });
    expect(slot.busy).toBe(false);
    expect(slot.issue).toBe('');
    slot.save(data, '꽃섬');
    expect(requests.length).toBe(2);
  } finally {
    spy.mockRestore();
  }
});

test('a rejected concurrent edit cannot be silently retried with a newer revision', async () => {
  const spy = spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 409 }));
  try {
    const slot = new CloudSlot('scope', 'a'.repeat(32));
    slot.save(profile(), '초록섬');
    await slot.flush();
    expect(slot.issue).toBe(SAVE_CONFLICT);
    slot.save(profile(), '다른 이름');
    expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
});
