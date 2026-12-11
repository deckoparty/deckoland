import type Phaser from 'phaser';
import type { Point } from '../../shared/village';

export const HELD_TOOLS = ['hoe', 'axe', 'pickaxe', 'watering'] as const;
export type HeldTool = (typeof HELD_TOOLS)[number];
export type ToolGesture = { tool: HeldTool; at: number; point: Point };

export type ToolPose = {
  side: -1 | 1;
  behind: boolean;
  rotation: number;
  scale: number;
  press: number;
};

const smooth = (p: number) => p * p * (3 - 2 * p);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const TOOL_SIZE = 84;
export const TOOL_GRIP = { x: 24 / TOOL_SIZE, y: 46 / TOOL_SIZE };

export function toolPose(
  tool: HeldTool,
  heading: Point,
  left: boolean,
  stride: number,
  sway: number,
  age: number,
  quiet: boolean,
): ToolPose {
  const side = Math.abs(heading.x) > 0.22 ? (heading.x < 0 ? -1 : 1) : left ? -1 : 1;
  const behind = heading.y < -0.35;
  const motion = !quiet && age >= 0 && age < 0.58;
  const down = motion ? smooth(clamp(age / 0.16)) * (1 - smooth(clamp((age - 0.26) / 0.32))) : 0;
  const swing = tool === 'watering' ? 0.54 : 1.39;
  const rest = tool === 'watering' ? -0.18 : behind ? -0.96 : -0.7;
  return {
    side,
    behind,
    rotation: (rest + down * swing + (quiet ? 0 : sway * 0.09 + Math.sin(stride * 2) * Math.abs(sway) * 0.025)) * side,
    scale: 1 - Math.abs(heading.y) * 0.14,
    press: down,
  };
}

/** Authored art at a local (0,0) contact point. Textures are baked once; no per-frame canvas redraw. */
export function bakeTools(textures: Phaser.Textures.TextureManager): void {
  const trace = (ctx: CanvasRenderingContext2D, ink: string, width: number, path: string, fill?: string) => {
    const shape = new Path2D(path);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(shape);
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = width;
    ctx.stroke(shape);
  };
  for (const tool of HELD_TOOLS) {
    const texture = textures.createCanvas(`held-${tool}`, TOOL_SIZE * 2, TOOL_SIZE * 2)!;
    const c = texture.getContext();
    c.scale(2, 2);
    c.translate(TOOL_GRIP.x * TOOL_SIZE, TOOL_GRIP.y * TOOL_SIZE);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (tool === 'watering') {
      trace(c, '#344e42', 2.6, 'M 5 -5 Q -7 -12 -7 -2 Q -7 6 3 6');
      trace(c, '#96ac87', 1, 'M 4 -5 Q -7 -10 -6 -2');
      trace(c, '#344e42', 2, 'M 14 1 L 24 -4 L 27 -2 L 18 6 Z', '#849d78');
      trace(c, '#344e42', 1.7, 'M 24 -4 L 27 -7 L 31 -3 L 28 0 Z', '#d2b47c');
      trace(c, '#344e42', 2, 'M 1 -6 Q 8 -8 15 -6 L 19 5 Q 15 10 4 8 Q 1 6 1 -6 Z', '#799b76');
      trace(c, '#c1c9a2', 1.3, 'M 6 -5 L 6 3 M 5 -6 Q 9 -7 14 -6');
    } else {
      trace(c, '#5e4531', 4.2, 'M -4 1 Q 8 0 25 0');
      trace(c, '#bb925e', 1.8, 'M -3 0 Q 10 -1 24 -1');
      const blade = {
        axe: 'M 22 2 L 22 -5 Q 24 -7 26 -7 L 31 -13 Q 36 -15 40 -13 Q 42 -8 40 -2 Q 34 0 29 -1 L 27 3 Z',
        pickaxe: 'M 15 -11 Q 27 -11 34 0 Q 37 4 38 8 Q 31 2 24 -1 Q 19 -4 15 -11 Z',
        hoe: 'M 23 -1 L 29 -1 L 31 5 L 37 7 L 36 11 L 26 9 L 24 4 Z',
      }[tool];
      trace(c, '#4f6158', 1.6, blade, '#9ead9a');
      trace(
        c,
        '#e2debb',
        1.1,
        {
          axe: 'M 29 -8 L 32 -11 Q 35 -12 38 -11',
          pickaxe: 'M 21 -8 Q 28 -5 32 0',
          hoe: 'M 26 1 L 29 6 L 34 8',
        }[tool],
      );
    }
    texture.refresh();
  }
}
