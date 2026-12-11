/** Scene lighting only; the shared calendar still decides which clock label is shown. */
export type LightPhase = 'dawn' | 'morning' | 'day' | 'evening' | 'night' | 'midnight';
export type Color = readonly [r: number, g: number, b: number, a: number];

export interface LightPalette {
  wash: readonly [Color, Color, Color];
  glow: { color: Color; x: number; y: number; size: number };
}

const PALETTES: Record<LightPhase, LightPalette> = {
  dawn: {
    wash: [
      [108, 118, 180, 0.36],
      [143, 130, 183, 0.23],
      [208, 151, 177, 0.25],
    ],
    glow: { color: [255, 182, 162, 0.19], x: 0.12, y: 0.76, size: 0.68 },
  },
  morning: {
    wash: [
      [239, 218, 153, 0.24],
      [255, 232, 167, 0.115],
      [235, 236, 176, 0.135],
    ],
    glow: { color: [255, 228, 142, 0.24], x: 0.12, y: 0.12, size: 0.7 },
  },
  day: {
    wash: [
      [200, 228, 248, 0.13],
      [227, 246, 245, 0.047],
      [232, 247, 209, 0.065],
    ],
    glow: { color: [255, 249, 209, 0.145], x: 0.54, y: 0.03, size: 0.58 },
  },
  evening: {
    wash: [
      [225, 133, 73, 0.27],
      [237, 139, 111, 0.2],
      [121, 83, 151, 0.24],
    ],
    glow: { color: [255, 173, 101, 0.26], x: 0.82, y: 0.18, size: 0.74 },
  },
  night: {
    wash: [
      [39, 49, 112, 0.5],
      [53, 68, 131, 0.36],
      [48, 51, 104, 0.44],
    ],
    glow: { color: [154, 178, 240, 0.14], x: 0.71, y: 0.19, size: 0.66 },
  },
  midnight: {
    wash: [
      [16, 28, 59, 0.61],
      [21, 44, 65, 0.51],
      [17, 33, 65, 0.6],
    ],
    glow: { color: [154, 211, 218, 0.13], x: 0.44, y: 0.33, size: 0.62 },
  },
};

// Half widths straddle each exact label transition, including midnight.
// In the middle of every time slot the matching palette is fully expressed.
const BOUNDARIES = [
  { hour: 0, from: 'night', to: 'midnight', halfWidth: 0.68 },
  { hour: 4, from: 'midnight', to: 'dawn', halfWidth: 0.63 },
  { hour: 7, from: 'dawn', to: 'morning', halfWidth: 0.53 },
  { hour: 11, from: 'morning', to: 'day', halfWidth: 0.53 },
  { hour: 17, from: 'day', to: 'evening', halfWidth: 0.73 },
  { hour: 20, from: 'evening', to: 'night', halfWidth: 0.68 },
] as const satisfies readonly { hour: number; from: LightPhase; to: LightPhase; halfWidth: number }[];

const dayHour = (hour: number) => ((hour % 24) + 24) % 24;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function blendColor(a: Color, b: Color, t: number): Color {
  const opacity = mix(a[3], b[3], t);
  const channel = (i: 0 | 1 | 2) => (opacity > 0 ? mix(a[i] * a[3], b[i] * b[3], t) / opacity : 0);
  return [channel(0), channel(1), channel(2), opacity];
}

function blend(a: LightPalette, b: LightPalette, t: number): LightPalette {
  return {
    wash: [
      blendColor(a.wash[0], b.wash[0], t),
      blendColor(a.wash[1], b.wash[1], t),
      blendColor(a.wash[2], b.wash[2], t),
    ],
    glow: {
      color: blendColor(a.glow.color, b.glow.color, t),
      x: mix(a.glow.x, b.glow.x, t),
      y: mix(a.glow.y, b.glow.y, t),
      size: mix(a.glow.size, b.glow.size, t),
    },
  };
}

export const inLightingPalette = (value: unknown): value is LightPhase =>
  typeof value === 'string' && Object.hasOwn(PALETTES, value);

export function lightPalette(hour: number, preview?: LightPhase): LightPalette {
  if (preview) return PALETTES[preview];
  const time = dayHour(Number.isFinite(hour) ? hour : 12);
  for (const { hour: edge, from, to, halfWidth } of BOUNDARIES) {
    const d = dayHour(time - edge + 12) - 12;
    if (Math.abs(d) > halfWidth) continue;
    const u = (d / halfWidth + 1) * 0.5;
    return blend(PALETTES[from], PALETTES[to], u * u * (3 - 2 * u));
  }
  const phase = BOUNDARIES.findLast(({ hour: edge }) => time >= edge)?.to ?? 'midnight';
  return PALETTES[phase];
}
