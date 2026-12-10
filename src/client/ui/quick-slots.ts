import { TOOLS, type Tool } from '../../shared/gardening';

export const SLOT_COUNT = 4;
export type Slot = Exclude<Tool, 'hand'> | null;

export function readGearSlots(value: unknown): Slot[] {
  const data = Array.isArray(value) ? value : [];
  const used = new Set<Tool>();
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const tool = data[i] as Tool;
    if (!tool || tool === 'hand' || !TOOLS.includes(tool) || used.has(tool)) return null;
    used.add(tool);
    return tool;
  });
}

export function putGearInSlot(slots: readonly Slot[], place: number, tool: Slot): Slot[] {
  if (place < 0 || place >= SLOT_COUNT || !Number.isInteger(place)) return [...slots];
  const next = slots.map((old, i) => (i === place ? tool : old === tool ? null : old));
  return readGearSlots(next);
}
