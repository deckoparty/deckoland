import type { FarmWeather } from './farming';
import { resolveSky } from './island-sky';
import { islandNoon } from './seasons';

/** Do not use the player's local sky preview to make soil wet. */
export const farmWeather: FarmWeather = (day) => resolveSky(islandNoon(day).getTime()).weather;
