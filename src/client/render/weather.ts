// Viewport-only atmosphere: sky tint, rain and snow on a transparent canvas.
// It never touches the world or input; the clock and forecast only decide what to draw.

import { islandDay, islandHour, islandNoon, islandSeason, type Season, type SeasonSetting } from '../../shared/seasons';
import { flakes, snowLayers } from './snowfall';

const SEQUENCE = {
  spring: ['clear', 'rain', 'clear', 'clear', 'rain', 'clear'],
  summer: ['clear', 'rain', 'rain', 'clear', 'rain', 'clear'],
  autumn: ['clear', 'rain', 'clear', 'clear', 'clear', 'clear'],
  winter: ['clear', 'snow', 'clear', 'snow', 'clear', 'clear'],
} as const;
const TIMES = ['dawn', 'morning', 'day', 'evening', 'night'] as const;
const WEATHER = ['clear', 'rain', 'snow'] as const;

export type TimeOfDay = (typeof TIMES)[number];
export type WeatherKind = (typeof WEATHER)[number];
export type TimeSetting = 'auto' | TimeOfDay;
export type WeatherSetting = 'auto' | WeatherKind;

export interface Sky {
  weather: WeatherKind;
  time: TimeOfDay;
  season: Season;
}

/** How much of the camera's travel each of the three particle layers follows (far to near). */
const DEPTH = [0.55, 0.8, 1] as const;
const wrap = (n: number, m: number) => ((n % m) + m) % m;
const lerp = (a: number, b: number, n: number) => a + (b - a) * n;

function dayWeather(day: number, season: Season): WeatherKind {
  const sequence = SEQUENCE[season];
  return sequence[wrap(day * 7 + Math.floor(day / 5), sequence.length)]!;
}

export function forecast(now = Date.now(), weather: WeatherSetting = 'auto', season: SeasonSetting = 'auto') {
  const today = islandDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const day = today + i;
    const date = islandNoon(day);
    return {
      date,
      weather: weather === 'auto' ? dayWeather(day, islandSeason(date.getTime(), season)) : weather,
    };
  });
}

/** The same KST clock drives the island's season, hour and daily weather. */
export function resolveSky(
  now = Date.now(),
  options: { time?: TimeSetting; weather?: WeatherSetting; season?: SeasonSetting } = {},
): Sky {
  const hour = islandHour(now);
  const season = islandSeason(now, options.season);
  const time = TIMES.includes(options.time as TimeOfDay)
    ? (options.time as TimeOfDay)
    : hour >= 5 && hour < 7
      ? 'dawn'
      : hour >= 7 && hour < 11
        ? 'morning'
        : hour >= 11 && hour < 17
          ? 'day'
          : hour >= 17 && hour < 20
            ? 'evening'
            : 'night';
  const weather = WEATHER.includes(options.weather as WeatherKind)
    ? (options.weather as WeatherKind)
    : dayWeather(islandDay(now), season);
  return { weather, time, season };
}

export class Atmosphere {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly reducedQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  private w = 0;
  private h = 0;
  private dpr = 0;
  private lastPaint = -Infinity;
  private lastKey = '';
  private nextSize = 0;

  // Stable particle seeds across scenes, frame rates, resizes, and reloads.
  private motes = Array.from({ length: 90 }, (_, i) => ({
    x: rand(i * 5),
    y: rand(i * 5 + 1),
    v: rand(i * 5 + 2),
    s: rand(i * 5 + 3),
    o: rand(i * 5 + 4),
  }));

  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: true });
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.pointerEvents = 'none';
  }

  /** Accepts either epoch milliseconds (deterministic tests) or a game-loop timestamp. */
  tick(
    nowMs = Date.now(),
    options: {
      time?: TimeSetting;
      weather?: WeatherSetting;
      season?: SeasonSetting;
      worldNow?: number;
      reducedMotion?: boolean;
      view?: { x: number; y: number; zoom: number };
    } = {},
  ): Sky {
    const givenEpoch = Number.isFinite(nowMs) && nowMs > 1e11;
    const wall = options.worldNow ?? (givenEpoch ? nowMs : Date.now());
    const frame = givenEpoch ? nowMs : Number.isFinite(nowMs) ? nowMs : performance.now();
    const sky = resolveSky(wall, options);
    const { weather, time, season } = sky;
    const reduced = options.reducedMotion ?? !!this.reducedQuery?.matches;
    if (!this.ctx) return sky;

    const key = `${weather}/${time}/${season}/${reduced}`;
    const changed = key !== this.lastKey;
    const resized = this.size(frame, changed || frame < this.lastPaint);
    // A clear frozen overlay needs no repaint, and weather is drawn at about 30 Hz.
    if (
      !changed &&
      !resized &&
      (weather === 'clear' || reduced || (frame - this.lastPaint >= 0 && frame - this.lastPaint < 30))
    ) {
      return sky;
    }
    this.lastKey = key;
    this.lastPaint = frame;
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.sky(time, weather);
    const t = reduced ? 0 : wrap(frame / 1000, 10007);
    const view = options.view ?? { x: 0, y: 0, zoom: 1 };
    const sx = reduced ? 0 : view.x * view.zoom;
    const sy = reduced ? 0 : view.y * view.zoom;
    if (weather === 'rain') this.rain(t, reduced, sx, sy);
    if (weather === 'snow' && !reduced) this.snow(frame / 1000, view);
    return sky;
  }

  private size(frame: number, force: boolean): boolean {
    if (!force && frame < this.nextSize) return false;
    this.nextSize = frame + 250;
    const rect = this.ctx!.canvas.getBoundingClientRect();
    const W = Math.max(1, rect.width);
    const H = Math.max(1, rect.height);
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    if (W === this.w && H === this.h && ratio === this.dpr) return false;
    this.w = W;
    this.h = H;
    this.dpr = ratio;
    this.ctx!.canvas.width = Math.round(W * ratio);
    this.ctx!.canvas.height = Math.round(H * ratio);
    this.ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
    return true;
  }

  private wash(color: string | CanvasGradient): void {
    const ctx = this.ctx!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  private sky(time: TimeOfDay, weather: WeatherKind): void {
    const ctx = this.ctx!;
    if (time === 'dawn') {
      const g = ctx.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, 'rgba(125,111,161,.26)');
      g.addColorStop(1, 'rgba(233,170,153,.16)');
      this.wash(g);
    } else if (time === 'morning') {
      this.wash('rgba(255,224,164,.12)');
    } else if (time === 'evening') {
      const g = ctx.createLinearGradient(0, 0, this.w * 0.3, this.h);
      // 2026-12-10: a clear golden sunset instead of a muddy orange-grey wash.
      g.addColorStop(0, 'rgba(255,176,92,.2)');
      g.addColorStop(0.58, 'rgba(255,150,112,.07)');
      g.addColorStop(1, 'rgba(126,92,160,.12)');
      this.wash(g);
    } else if (time === 'night') {
      const g = ctx.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, 'rgba(34,45,101,.46)');
      g.addColorStop(0.5, 'rgba(40,56,106,.33)');
      g.addColorStop(1, 'rgba(28,35,79,.43)');
      this.wash(g);
    }
    if (weather === 'rain') this.wash('rgba(70,110,140,.09)');
    if (weather === 'snow') this.wash('rgba(216,232,243,.075)');
  }

  // Nearer layers slide further as the camera walks, which gives rain and snow real depth.
  private rain(t: number, reduced: boolean, sx: number, sy: number): void {
    const ctx = this.ctx!;
    const { w, h } = this;
    // Three grouped depths reduce context changes while retaining a sense of space.
    ctx.lineCap = 'round';
    for (let layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      for (let i = layer; i < this.motes.length; i += 3) {
        if (reduced && i % 4) continue;
        const p = this.motes[i]!;
        const l = lerp(6, 18, p.s);
        const x = wrap(p.x * (w + 36) - t * (38 + 25 * p.v) - sx * DEPTH[layer]!, w + 36) - 18;
        const y = wrap(p.y * (h + 36) + t * (198 + 260 * p.v) - sy * DEPTH[layer]!, h + 36) - 18;
        ctx.moveTo(x, y);
        ctx.lineTo(x - l * 0.28, y + l);
      }
      ctx.strokeStyle = ['rgba(203,237,255,.30)', 'rgba(236,248,255,.43)', 'rgba(232,246,254,.60)'][layer]!;
      ctx.lineWidth = [1, 1.3, 1.65][layer]!;
      ctx.stroke();
    }
  }

  private snow(t: number, view: { x: number; y: number; zoom: number }): void {
    const ctx = this.ctx!;
    const frame = { ...view, width: this.w, height: this.h };
    for (const [index, layer] of snowLayers.entries()) {
      ctx.beginPath();
      flakes(index, frame, t, (x, y, r) => {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      });
      ctx.fillStyle = `rgba(255,253,244,${layer.opacity})`;
      ctx.fill();
    }
  }
}

function rand(i: number): number {
  const seed = Math.sin(73.79 * i + 2801.19) * 43758.5453;
  return seed - Math.floor(seed);
}
