import { describe, expect, test } from 'bun:test';
import { HELD_TOOLS, toolPose } from '../../src/client/render/held-tool-art';

describe('tools anchored to the Decko flank', () => {
  test('four headings switch the carry flank, depth and foreshortening', () => {
    const east = toolPose('hoe', { x: 1, y: 0 }, false, 0, 0, Infinity, false);
    const west = toolPose('hoe', { x: -1, y: 0 }, true, 0, 0, Infinity, false);
    const north = toolPose('hoe', { x: 0, y: -1 }, true, 0, 0, Infinity, false);
    const south = toolPose('hoe', { x: 0, y: 1 }, true, 0, 0, Infinity, false);
    expect(east).toMatchObject({ side: 1, behind: false, scale: 1 });
    expect(west).toMatchObject({ side: -1, behind: false, scale: 1, rotation: -east.rotation });
    expect(north).toMatchObject({ side: -1, behind: true });
    expect(south).toMatchObject({ side: -1, behind: false });
    expect(north.scale).toBeLessThan(east.scale);
    expect(south.scale).toBeLessThan(east.scale);
  });

  test.each(HELD_TOOLS)('%s keeps contact while dipping, settling and respecting reduced motion', (tool) => {
    const heading = { x: 1, y: 0 };
    const rest = toolPose(tool, heading, false, 0, 0, Infinity, false);
    const use = toolPose(tool, heading, false, 0, 0, 0.2, false);
    expect(use).toMatchObject({ side: rest.side, behind: rest.behind, scale: rest.scale, press: 1 });
    expect(use.rotation).toBeGreaterThan(rest.rotation + 0.4);
    if (tool === 'watering') expect(use.rotation).toBeGreaterThan(0);
    expect(toolPose(tool, heading, false, 0, 0, 0.6, false)).toEqual(rest);
    expect(toolPose(tool, heading, false, 1.5, 1, 0.2, true)).toEqual(rest);
  });
});
