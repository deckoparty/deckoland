import { describe, expect, test } from 'bun:test';
import { createNpc, NPC_DECKOS, NPC_HOME_SLOTS, type NpcMode, stepNpc } from '../../src/shared/npc-deckos';

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('title-screen friends', () => {
  test('four friends live in four different homes, never the player’s slot 0', () => {
    expect(NPC_DECKOS).toHaveLength(4);
    expect(new Set(NPC_HOME_SLOTS).size).toBe(4);
    expect(NPC_HOME_SLOTS).not.toContain(0);
  });

  test('they wander, go in, come out again and never step on blocked ground', () => {
    const stand = { x: 100, y: 100 };
    // A wall of blocked ground east of x = 160 and a pond to the south.
    const clear = (x: number, y: number) => x < 160 && y < 190;
    for (const spec of NPC_DECKOS) {
      const world = { clear, random: seeded(spec.slot * 7919) };
      const npc = createNpc(spec, stand, world);
      const modes = new Set<NpcMode>();
      let hiddenSeconds = 0;
      let travelled = 0;
      for (let i = 0; i < 60 * 600; i++) {
        const step = stepNpc(npc, 1 / 60, world);
        modes.add(npc.mode);
        travelled += Math.hypot(step.x, step.y);
        if (!npc.visible) hiddenSeconds += 1 / 60;
        else expect(clear(npc.x, npc.y)).toBe(true);
        expect(Math.hypot(npc.x - stand.x, npc.y - stand.y)).toBeLessThan(260);
      }
      expect(modes.has('walk')).toBe(true);
      expect(modes.has('enter')).toBe(true);
      expect(modes.has('inside')).toBe(true);
      expect(modes.has('exit')).toBe(true);
      expect(travelled).toBeGreaterThan(200);
      expect(hiddenSeconds).toBeGreaterThan(20);
      expect(hiddenSeconds).toBeLessThan(560);
    }
  });

  test('a friend boxed in by blocked ground just stays put instead of freezing the loop', () => {
    const world = { clear: (x: number, y: number) => x === 50 && y === 50, random: seeded(3) };
    const npc = createNpc(NPC_DECKOS[0]!, { x: 50, y: 50 }, world);
    for (let i = 0; i < 60 * 120; i++) stepNpc(npc, 1 / 60, world);
    expect(npc.x).toBe(50);
    expect(npc.y).toBe(50);
  });
});
