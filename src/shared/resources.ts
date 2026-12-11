export const RESOURCE_GROW_MS = { stone: 45_000, wood: 32_000 } as const;
export const RESOURCE_GAIN = { stone: 2, wood: 2 } as const;

export type Resource = keyof typeof RESOURCE_GROW_MS;
export type GatherOp = 'chip-rock' | 'gather-wood';
export const gatherKind = (op: string): Resource | undefined =>
  op === 'chip-rock' ? 'stone' : op === 'gather-wood' ? 'wood' : undefined;
