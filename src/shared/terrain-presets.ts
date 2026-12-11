// Six hand-picked islands a new village can start on. Each one is just a v3 recipe seed, so the
// server and every other client build exactly the same land from it. They were chosen so the river
// starts and ends in clearly different places (its middle crossing at the bridge is fixed by the game).
export const TERRAIN_PRESETS = [
  { seed: '00000000000000000000000000a166dd', name: '서쪽 물길' },
  { seed: '000000000000000000000000003e52cf', name: '동쪽 물길' },
  { seed: '0000000000000000000000000149321e', name: '굽이굽이 강마을' },
  { seed: '0000000000000000000000000027f371', name: '곧은 강마을' },
  { seed: '00000000000000000000000000baf86d', name: '북서쪽 샘' },
  { seed: '0000000000000000000000000152c8b4', name: '비스듬한 강마을' },
] as const;
