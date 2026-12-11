import type { Tool } from './gardening';
import type { Pocket } from './pocket';

export const GEAR = { hoe: 'hoes', rod: 'rods', path: 'pathKits', axe: 'axes', pickaxe: 'pickaxes' } as const;
export type Gear = keyof typeof GEAR;

export function isGear(tool: string): tool is Gear {
  return Object.hasOwn(GEAR, tool);
}

export function ownsTool(pocket: Pocket, tool: Tool): boolean {
  return !isGear(tool) || pocket[GEAR[tool]] > 0;
}

/** For authoritative gameplay; hotbar slots are only a local UI preference. */
export function ownsToolForAction(pocket: Pocket, op: string): boolean {
  if (op === 'lay' || op === 'lift') return ownsTool(pocket, 'path');
  if (op === 'level') return ownsTool(pocket, 'path') || ownsTool(pocket, 'hoe');
  if (op === 'gather-wood') return ownsTool(pocket, 'axe');
  if (op === 'chip-rock') return ownsTool(pocket, 'pickaxe');
  if (op === 'cast' || op === 'reel') return ownsTool(pocket, 'rod');
  if (['weed', 'till', 'sow', 'reap', 'pull-tree'].includes(op)) return ownsTool(pocket, 'hoe');
  return true;
}
