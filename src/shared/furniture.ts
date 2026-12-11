export const FURNITURE = ['bench', 'mat', 'flowers', 'fence', 'lantern', 'mailbox'] as const;
export type Furniture = (typeof FURNITURE)[number];

interface FurnitureSpec {
  put: string;
  take: string;
  placed: string;
  lifted: string;
  top: number;
  foot?: readonly [number, number];
  seat?: boolean;
}

export const FURNITURE_SPEC: Record<Furniture, FurnitureSpec> = {
  bench: {
    put: '벤치 놓기',
    take: '벤치 거두기',
    placed: '벤치를 놓았어요.',
    lifted: '벤치를 거뒀어요.',
    top: 38,
    foot: [28, 14],
    seat: true,
  },
  mat: {
    put: '돗자리 펴기',
    take: '돗자리 접기',
    placed: '돗자리를 폈어요.',
    lifted: '돗자리를 접었어요.',
    top: 18,
    seat: true,
  },
  flowers: { put: '화단 놓기', take: '화단 거두기', placed: '화단을 놓았어요.', lifted: '화단을 거뒀어요.', top: 28 },
  fence: {
    put: '나무 울타리 놓기',
    take: '나무 울타리 거두기',
    placed: '울타리를 놓았어요.',
    lifted: '울타리를 거뒀어요.',
    top: 30,
    foot: [25, 11],
  },
  mailbox: {
    put: '우체통 놓기',
    take: '우체통 거두기',
    placed: '우체통을 놓았어요.',
    lifted: '우체통을 거뒀어요.',
    top: 49,
    foot: [15, 11],
  },
  lantern: {
    put: '정원등 놓기',
    take: '정원등 거두기',
    placed: '정원등을 놓았어요.',
    lifted: '정원등을 거뒀어요.',
    top: 43,
    foot: [11, 9],
  },
};

export const isFurniture = (kind: string): kind is Furniture => FURNITURE.some((item) => item === kind);
export const placing = (op: string) => FURNITURE.find((item) => op === `place-${item}`);
export const lifting = (op: string) => FURNITURE.find((item) => op === `lift-${item}`);

// Keep the same clearance for any placement with a blocking footprint, on both client and server.
export function needsPlacementSpace(op: string): boolean {
  const item = placing(op);
  return op === 'plant-tree' || (item !== undefined && FURNITURE_SPEC[item].foot !== undefined);
}
