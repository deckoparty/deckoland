// Viewport-only atmosphere: sky tint, rain and snow on a transparent canvas.
// It never touches the world or input; the clock and forecast only decide what to draw.

import { islandDay, islandHour, islandNoon, islandSeason, type Season, type SeasonSetting } from '../../shared/seasons';
import { type Color, inLightingPalette, type LightPalette, lightPalette } from './lighting';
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

type View = { x: number; y: number; zoom: number };
type ShelteredRoom = { x: number; y: number; w: number; h: number; strength: number };

const cssColor = ([r, g, b, a]: Color, visibility = 1) =>
  `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${(a * visibility).toFixed(4)})`;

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
      view?: View;
      room?: ShelteredRoom;
    } = {},
  ): Sky {
    const givenEpoch = Number.isFinite(nowMs) && nowMs > 1e11;
    const wall = options.worldNow ?? (givenEpoch ? nowMs : Date.now());
    const frame = givenEpoch ? nowMs : Number.isFinite(nowMs) ? nowMs : performance.now();
    const sky = resolveSky(wall, options);
    const { weather, season } = sky;
    const reduced = options.reducedMotion ?? !!this.reducedQuery?.matches;
    if (!this.ctx) return sky;

    // Prefer the shared clock when supplied. The fallback only supports an
    // older standalone build that does not yet export the calendar in Sky.
    const calendar = (sky as Sky & { calendar?: { hour: number; minute: number } }).calendar;
    const legacyHour = ((Math.floor(wall / 60_000) + 540) % 1440) / 60;
    const hour = calendar ? calendar.hour + calendar.minute / 60 : legacyHour;
    const preview = inLightingPalette(options.time) ? options.time : undefined;
    const view = options.view ?? { x: 0, y: 0, zoom: 1 };
    const room = options.room && options.room.strength > 0.01 ? options.room : null;
    const roomKey = room
      ? [room.x, room.y, view.x * view.zoom, view.y * view.zoom, view.zoom * 50, room.strength * 56]
          .map(Math.round)
          .join('/')
      : '';
    const key = `${weather}/${preview ?? Math.round(hour * 60)}/${season}/${reduced}/${roomKey}`;
    const changed = key !== this.lastKey;
    const resized = this.size(frame, changed || frame < this.lastPaint);
    // Minute keys keep twilight smooth without redrawing clear skies every frame.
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
    this.sky(lightPalette(hour, preview), weather);
    const t = reduced ? 0 : wrap(frame / 1000, 10007);
    const sx = reduced ? 0 : view.x * view.zoom;
    const sy = reduced ? 0 : view.y * view.zoom;
    if (weather === 'rain') this.rain(t, reduced, sx, sy);
    if (weather === 'snow' && !reduced) this.snow(frame / 1000, view);
    if (room) this.shelter(room, view);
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

  private sky(palette: LightPalette, weather: WeatherKind): void {
    const ctx = this.ctx!;
    const fill = ctx.createLinearGradient(0, 0, 0, this.h);
    fill.addColorStop(0, cssColor(palette.wash[0]));
    fill.addColorStop(0.54, cssColor(palette.wash[1]));
    fill.addColorStop(1, cssColor(palette.wash[2]));
    this.wash(fill);
    const { color, x, y, size } = palette.glow;
    const cx = x * this.w;
    const cy = y * this.h;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(this.w, this.h) * size);
    glow.addColorStop(0, cssColor(color, weather === 'clear' ? 1 : 0.56));
    glow.addColorStop(0.48, cssColor(color, weather === 'clear' ? 0.46 : 0.26));
    glow.addColorStop(1, cssColor(color, 0));
    this.wash(glow);
    if (weather === 'rain') this.wash('rgba(70,110,140,.09)');
    if (weather === 'snow') this.wash('rgba(216,232,243,.075)');
  }

  /** Preserve the already-lit room. Cut the atmosphere once per actual paint;
   * applying destination-out on every game tick would erase the mask cumulatively. */
  private shelter(room: ShelteredRoom, view: View): void {
    const ctx = this.ctx!;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.translate((room.x - view.x + room.w * 0.57) * view.zoom, (room.y - view.y + room.h * 0.6) * view.zoom);
    // Keep the clean light inside the cutaway instead of making a halo in the grass.
    ctx.scale(room.w * 0.38 * view.zoom, room.h * 0.42 * view.zoom);
    const edge = ctx.createRadialGradient(0, 0, 0.46, 0, 0, 1);
    edge.addColorStop(0, cssColor([255, 255, 255, 0.98], room.strength));
    edge.addColorStop(0.63, cssColor([255, 255, 255, 0.92], room.strength));
    edge.addColorStop(1, 'transparent');
    ctx.fillStyle = edge;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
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
