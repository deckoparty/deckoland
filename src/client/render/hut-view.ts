// Inside the snake hut: a plank-floored maze seen from above, lit only around the Decko.
import { cellPoint, type HutRun, moverPoint } from '../../shared/hut';
import type { Point } from '../../shared/map';

const WALL = '#5a3b22';
const FLOOR = '#c9965c';
const PLANK = 'rgba(120, 76, 38, 0.22)';
/** Cells of clear sight around the Decko; beyond it the hut is dim, not black. */
const SIGHT = 3.4;
const TRAIL = 9;

export class HutView {
  /** Recent head positions per snake; the body is drawn along them. */
  private trails = new Map<number, Point[]>();
  private run: HutRun | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly decko: HTMLCanvasElement,
  ) {}

  draw(run: HutRun, t: number, reducedMotion: boolean): void {
    if (run !== this.run) {
      this.run = run;
      this.trails.clear();
    }
    const canvas = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const box = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width * dpr));
    const h = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    const { maze } = run;
    const size = Math.min(w / (maze.cols + 0.8), h / (maze.rows + 1.3));
    const ox = (w - size * maze.cols) / 2;
    const oy = (h - size * maze.rows) / 2 - size * 0.15;
    const at = (p: Point): Point => ({ x: ox + (p.x + 0.5) * size, y: oy + (p.y + 0.5) * size });

    g.clearRect(0, 0, w, h);
    // Floor planks.
    g.fillStyle = FLOOR;
    g.fillRect(ox, oy, size * maze.cols, size * maze.rows);
    g.strokeStyle = PLANK;
    g.lineWidth = Math.max(1, size * 0.03);
    for (let r = 0; r <= maze.rows * 2; r++) {
      const y = oy + (r * size) / 2;
      g.beginPath();
      g.moveTo(ox, y);
      g.lineTo(ox + size * maze.cols, y);
      g.stroke();
      for (let c = (r % 2) * 0.5; c < maze.cols; c += 1.5) {
        g.beginPath();
        g.moveTo(ox + c * size, y);
        g.lineTo(ox + c * size, y + size / 2);
        g.stroke();
      }
    }

    // Dens: dark holes in the floorboards.
    for (const den of run.dens) {
      const p = at(cellPoint(maze, den));
      g.fillStyle = '#2c1c12';
      g.beginPath();
      g.ellipse(p.x, p.y + size * 0.08, size * 0.3, size * 0.2, 0, 0, Math.PI * 2);
      g.fill();
    }

    // The door in the bottom wall: shut until every acorn is in the bag.
    const door = at(cellPoint(maze, run.start));
    const open = run.acorns.length === 0;
    g.fillStyle = open ? '#9ed36a' : '#7b5231';
    g.fillRect(door.x - size * 0.34, oy + size * maze.rows - size * 0.06, size * 0.68, size * 0.32);
    if (open) {
      g.fillStyle = 'rgba(190, 240, 140, 0.35)';
      g.beginPath();
      g.arc(door.x, door.y, size * (0.5 + 0.08 * Math.sin(t * 5)), 0, Math.PI * 2);
      g.fill();
    }

    // Acorns.
    for (const i of run.acorns) {
      const p = at(cellPoint(maze, i));
      const bob = reducedMotion ? 0 : Math.sin(t * 3 + i) * size * 0.04;
      acorn(g, p.x, p.y + bob, size * 0.32);
    }

    // Walls.
    g.strokeStyle = WALL;
    g.lineCap = 'round';
    g.lineWidth = Math.max(3, size * 0.16);
    g.beginPath();
    for (let r = 0; r < maze.rows; r++)
      for (let c = 0; c < maze.cols; c++) {
        const bits = maze.open[r * maze.cols + c]!;
        const x = ox + c * size;
        const y = oy + r * size;
        if (!(bits & 1)) {
          g.moveTo(x, y);
          g.lineTo(x + size, y);
        }
        if (!(bits & 8)) {
          g.moveTo(x, y);
          g.lineTo(x, y + size);
        }
        if (c === maze.cols - 1 && !(bits & 2)) {
          g.moveTo(x + size, y);
          g.lineTo(x + size, y + size);
        }
        if (r === maze.rows - 1 && !(bits & 4) && !(r * maze.cols + c === run.start)) {
          g.moveTo(x, y + size);
          g.lineTo(x + size, y + size);
        }
      }
    g.stroke();

    // Snakes.
    run.snakes.forEach((snake, n) => {
      const head = moverPoint(maze, snake);
      let trail = this.trails.get(n) ?? [];
      // A jump (new run, or a test placing the snake) starts a fresh body instead of a long line.
      if (trail[0] && Math.hypot(trail[0].x - head.x, trail[0].y - head.y) > 1.5) trail = [];
      const last = trail[0];
      if (!last || Math.hypot(last.x - head.x, last.y - head.y) > 0.12) trail.unshift({ ...head });
      trail.length = Math.min(trail.length, TRAIL);
      this.trails.set(n, trail);
      snakeBody(g, trail.map(at), size, snake.face, snake.hunting, t, reducedMotion);
    });

    // The Decko.
    const me = at(moverPoint(maze, run.player));
    const step = reducedMotion || run.player.from === run.player.to ? 0 : Math.abs(Math.sin(t * 12)) * size * 0.06;
    const sprite = size * 1.7;
    g.save();
    if (run.player.face.x < 0) {
      g.translate(me.x, 0);
      g.scale(-1, 1);
      g.translate(-me.x, 0);
    }
    g.drawImage(this.decko, me.x - sprite / 2, me.y - sprite * 0.6 - step, sprite, sprite);
    g.restore();

    // Lantern light around the Decko; the rest of the hut stays dim.
    const light = g.createRadialGradient(me.x, me.y, size * 0.6, me.x, me.y, size * SIGHT);
    light.addColorStop(0, 'rgba(18, 10, 6, 0)');
    light.addColorStop(1, 'rgba(18, 10, 6, 0.72)');
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
  }
}

function acorn(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = '#b8743a';
  g.beginPath();
  g.ellipse(x, y + r * 0.25, r * 0.72, r * 0.85, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#6e4826';
  g.beginPath();
  g.ellipse(x, y - r * 0.28, r * 0.86, r * 0.45, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#6e4826';
  g.lineWidth = Math.max(1.5, r * 0.18);
  g.beginPath();
  g.moveTo(x, y - r * 0.6);
  g.lineTo(x + r * 0.15, y - r * 0.95);
  g.stroke();
  g.fillStyle = 'rgba(255, 236, 200, 0.55)';
  g.beginPath();
  g.ellipse(x - r * 0.25, y + r * 0.2, r * 0.14, r * 0.26, 0, 0, Math.PI * 2);
  g.fill();
}

function snakeBody(
  g: CanvasRenderingContext2D,
  points: Point[],
  size: number,
  face: Point,
  hunting: boolean,
  t: number,
  still: boolean,
): void {
  const head = points[0];
  if (!head) return;
  const wiggle = (i: number) => (still ? 0 : Math.sin(t * 9 - i * 1.3) * size * 0.08);
  const path = points.map((p, i) => ({ x: p.x - face.y * wiggle(i), y: p.y + face.x * wiggle(i) }));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [color, width] of [
    ['#3f7a35', 0.42],
    ['#79b851', 0.3],
  ] as const) {
    g.strokeStyle = color;
    // One stroke per segment so the body tapers toward the tail.
    for (let i = 1; i < path.length; i++) {
      g.lineWidth = size * width * (1 - (i / path.length) * 0.6);
      g.beginPath();
      g.moveTo(path[i - 1]!.x, path[i - 1]!.y);
      g.lineTo(path[i]!.x, path[i]!.y);
      g.stroke();
    }
  }
  // Head with eyes; a flicking tongue while it hunts.
  const hx = head.x + face.x * size * 0.1;
  const hy = head.y + face.y * size * 0.1;
  g.fillStyle = '#3f7a35';
  g.beginPath();
  g.ellipse(hx, hy, size * 0.27, size * 0.24, Math.atan2(face.y, face.x), 0, Math.PI * 2);
  g.fill();
  if (hunting && !still && Math.sin(t * 14) > 0) {
    g.strokeStyle = '#d6453d';
    g.lineWidth = Math.max(1.5, size * 0.05);
    g.beginPath();
    g.moveTo(hx + face.x * size * 0.22, hy + face.y * size * 0.22);
    g.lineTo(hx + face.x * size * 0.42, hy + face.y * size * 0.42);
    g.stroke();
  }
  const side = { x: -face.y, y: face.x };
  for (const s of [-1, 1]) {
    const ex = hx + face.x * size * 0.08 + side.x * s * size * 0.11;
    const ey = hy + face.y * size * 0.08 + side.y * s * size * 0.11 - (face.y === 0 ? size * 0.04 : 0);
    g.fillStyle = '#fffbe9';
    g.beginPath();
    g.arc(ex, ey, size * 0.07, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = hunting ? '#7a1d16' : '#1e2a1a';
    g.beginPath();
    g.arc(ex + face.x * size * 0.02, ey + face.y * size * 0.02, size * 0.035, 0, Math.PI * 2);
    g.fill();
  }
}
