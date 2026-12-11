// The baby chameleon that rides on a Decko's head. Its colour is worked out the same way on every
// screen from things everyone already shares (the Decko's body colour, the island's weather and season),
// so only "the pet is out" travels over the network.

export const PET_PRICE = 40;

/** What the island looks like right now; matches the client's resolved sky. */
export interface PetSurroundings {
  weather: 'clear' | 'rain' | 'snow';
  season: 'spring' | 'summer' | 'autumn' | 'winter';
}

/** Rain and snow take over the colour; on a clear day the season shows through. */
const WEATHER_TINT = { rain: '#3f9fa3', snow: '#e8e4f6' } as const;
const SEASON_TINT = { spring: '#f2a6c2', summer: '#6fbf4a', autumn: '#e48a3c', winter: '#f2f6fb' } as const;
/** How much of the surroundings shows on top of the Decko's own colour. */
const WEATHER_SHARE = 0.75;
const SEASON_SHARE = 0.45;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = ([r, g, b]: Rgb): string =>
  `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export function mixColor(a: string, b: string, share: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * share) as Rgb);
}

/** The colour the chameleon is turning toward: its Decko's body colour blended with the weather or season. */
export function chameleonColor(body: string, around: PetSurroundings): string {
  if (around.weather === 'rain' || around.weather === 'snow')
    return mixColor(body, WEATHER_TINT[around.weather], WEATHER_SHARE);
  return mixColor(body, SEASON_TINT[around.season], SEASON_SHARE);
}

/** Eases a shown colour toward the target; about 1.5 s to settle. */
export function stepColor(shown: string, target: string, dt: number): string {
  if (shown === target) return shown;
  const share = Math.min(1, dt * 2.4);
  const [a, b] = [rgb(shown), rgb(target)];
  // Each channel moves at least one step so rounding can never stall the easing short of the target.
  return hex(
    a.map((v, i) => {
      const gap = b[i]! - v;
      const move = gap * share;
      return Math.abs(move) < 1 ? v + Math.sign(gap) * Math.min(1, Math.abs(gap)) : v + move;
    }) as Rgb,
  );
}
