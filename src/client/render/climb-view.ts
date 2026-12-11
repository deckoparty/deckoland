// The acorn tree climb, seen from the side: bark behind, mushroom shelves, vines and rest branches.
import { CLIMB_WIDTH, type ClimbRun, type Ledge, type Vine } from '../../shared/climb';
import { acorn, paintSquirrel } from './squirrel-art';

const SHELVES = ['#e8a65a', '#f0d3a0', '#d9824a', '#e9c27a'];

export class ClimbView {
  /** Camera height (tiles) at the frame's focus line; eases after the Decko. */
  private cam = 0;
  private run: ClimbRun | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly decko: HTMLCanvasElement,
  ) {}

  draw(run: ClimbRun, t: number, dt: number, reducedMotion: boolean): void {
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
    const { course } = run;
    const s = Math.min(w / (CLIMB_WIDTH + 1.2), h / 8.5);
    const ox = (w - CLIMB_WIDTH * s) / 2;
    const focus = h * 0.6;
    if (run !== this.run) {
      this.run = run;
      this.cam = run.y;
    }
    // A fall is followed quickly so the landing is never off screen.
    const target = run.y + 0.8;
    const ease = reducedMotion ? 1 : 1 - Math.exp(-dt * (target < this.cam - 3 ? 12 : 5));
    this.cam += (target - this.cam) * ease;
    const lowest = (h - focus) / s - 0.6;
    const cam = Math.max(this.cam, lowest);
    const X = (x: number) => ox + x * s;
    const Y = (y: number) => focus - (y - cam) * s;
    const visible = (y: number) => Y(y) > -s * 3 && Y(y) < h + s * 3;

    // Sky that climbs from forest light to sunset and stars near the crown.
    const k = Math.min(1, Math.max(0, cam / course.top));
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, mix('#9fd3e8', '#2d2f63', Math.max(0, k - 0.55) / 0.45));
    sky.addColorStop(1, mix('#d6eec8', '#f3b07a', Math.max(0, k - 0.45) / 0.55));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    if (k > 0.75) {
      g.fillStyle = `rgba(255, 250, 220, ${(k - 0.75) * 3})`;
      for (let i = 0; i < 40; i++) {
        const sx = (i * 97.3) % w;
        const sy = (i * 53.1) % (h * 0.6);
        g.fillRect(sx, sy, 2 * dpr, 2 * dpr);
      }
    }
    // Far leaves drift slowly behind (parallax).
    g.fillStyle = 'rgba(70, 120, 60, 0.28)';
    for (let i = -2; i < 12; i++) {
      const base = Math.floor((cam * 0.35) / 4) * 4 + i * 4;
      const y = focus - (base - cam * 0.35) * s;
      for (const side of [-1, 1]) {
        const x =
          side < 0
            ? ox - s * (0.4 + ((base * 7) % 3) * 0.3)
            : ox + CLIMB_WIDTH * s + s * (0.4 + ((base * 5) % 3) * 0.3);
        g.beginPath();
        g.ellipse(x, y, s * 1.4, s * 0.9, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // The trunk's bark fills the course.
    g.fillStyle = '#8a5d3a';
    g.fillRect(ox, 0, CLIMB_WIDTH * s, h);
    g.strokeStyle = 'rgba(60, 36, 18, 0.35)';
    g.lineWidth = Math.max(1, s * 0.06);
    for (let i = 1; i < CLIMB_WIDTH; i += 1.75) {
      g.beginPath();
      for (let y = -1; y <= h / s + 1; y += 0.5) {
        const wy = cam + (focus - y * s) / s;
        const bend = Math.sin(wy * 0.7 + i * 2.3) * s * 0.18;
        if (y === -1) g.moveTo(X(i) + bend, y * s);
        else g.lineTo(X(i) + bend, y * s);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(40, 22, 10, 0.25)';
    g.fillRect(ox, 0, s * 0.5, h);
    g.fillRect(ox + CLIMB_WIDTH * s - s * 0.5, 0, s * 0.5, h);

    // Height marks every 10 m on the left edge.
    g.fillStyle = 'rgba(255, 248, 230, 0.85)';
    g.font = `700 ${Math.max(10, s * 0.3)}px sans-serif`;
    g.textAlign = 'left';
    for (let m = 10; m < course.top; m += 10) {
      if (!visible(m)) continue;
      g.fillRect(ox, Y(m) - 1, s * 0.35, 2);
      g.fillText(`${m}m`, ox + s * 0.42, Y(m) + s * 0.1);
    }

    // Ground: moss and Dami waving goodbye.
    if (visible(0)) {
      g.fillStyle = '#5f8f3d';
      g.fillRect(0, Y(0), w, h - Y(0) + 2);
      g.fillStyle = '#7dbb52';
      g.fillRect(0, Y(0), w, s * 0.22);
      paintSquirrel(g, X(CLIMB_WIDTH - 1.2), Y(0), s * 1.25, -1, reducedMotion ? 0.5 : (Math.sin(t * 4) + 1) / 2);
    }

    for (const v of course.vines) if (visible(v.to) || visible(v.from)) vine(g, v, X, Y, s, t, reducedMotion);
    course.ledges.forEach((l, i) => {
      if (l.y > 0 && visible(l.y)) ledge(g, l, i, X, Y, s, course.rests.indexOf(l.y));
    });

    // The golden acorn on the crown.
    const goal = course.goal;
    if (visible(goal.y) && run.status !== 'done') {
      const bob = reducedMotion ? 0 : Math.sin(t * 3) * s * 0.08;
      const glow = g.createRadialGradient(X(goal.x), Y(goal.y + 0.8), 0, X(goal.x), Y(goal.y + 0.8), s * 1.4);
      glow.addColorStop(0, 'rgba(255, 228, 120, 0.7)');
      glow.addColorStop(1, 'rgba(255, 228, 120, 0)');
      g.fillStyle = glow;
      g.fillRect(X(goal.x) - s * 1.5, Y(goal.y + 0.8) - s * 1.5, s * 3, s * 3);
      acorn(g, X(goal.x), Y(goal.y + 0.75) + bob, s * 0.55, true);
    }

    // The Decko: a little squash on landing, flipped to face where it goes.
    const squash = reducedMotion ? 0 : Math.max(0, 1 - run.landed / 0.16) * 0.22;
    const sprite = s * 1.45;
    const dx = X(run.x);
    const dy = Y(run.y);
    g.save();
    g.translate(dx, dy);
    if (run.face < 0) g.scale(-1, 1);
    if (run.vine >= 0 && !reducedMotion) g.rotate(Math.sin(run.y * 3) * 0.08);
    g.scale(1 + squash, 1 - squash);
    g.drawImage(this.decko, -sprite / 2, -sprite * 0.75, sprite, sprite);
    g.restore();
    // At the top the Decko holds the golden acorn up overhead.
    if (run.status === 'done')
      acorn(g, dx, dy - sprite * 0.72 - (reducedMotion ? 0 : Math.abs(Math.sin(t * 6)) * s * 0.1), s * 0.5, true);
  }
}

function ledge(
  g: CanvasRenderingContext2D,
  l: Ledge,
  i: number,
  X: (x: number) => number,
  Y: (y: number) => number,
  s: number,
  rest: number,
): void {
  const top = Y(l.y);
  if (l.rest) {
    // A thick branch across the whole tree, with a lantern: a rest that catches falls.
    const x0 = X(l.x) - s * 0.6;
    const x1 = X(l.x + l.w) + s * 0.6;
    g.fillStyle = '#6b4426';
    g.beginPath();
    g.roundRect(x0, top - s * 0.04, x1 - x0, s * 0.42, s * 0.2);
    g.fill();
    g.fillStyle = '#a0703f';
    g.fillRect(x0, top - s * 0.04, x1 - x0, s * 0.1);
    g.fillStyle = '#6fa548';
    for (let x = l.x + 0.6; x < l.x + l.w; x += 1.9) {
      g.beginPath();
      g.ellipse(X(x), top + s * 0.4, s * 0.32, s * 0.16, 0.4, 0, Math.PI * 2);
      g.fill();
    }
    if (rest >= 0) {
      const lx = X(l.x + l.w - 1.4);
      g.strokeStyle = '#3c2a1a';
      g.lineWidth = Math.max(1, s * 0.04);
      g.beginPath();
      g.moveTo(lx, top);
      g.lineTo(lx, top - s * 0.9);
      g.stroke();
      g.fillStyle = '#ffd77a';
      g.beginPath();
      g.roundRect(lx - s * 0.16, top - s * 1.2, s * 0.32, s * 0.36, s * 0.08);
      g.fill();
      g.fillStyle = '#fff8e8';
      g.beginPath();
      g.roundRect(X(l.x + 1), top - s * 0.86, s * 1.5, s * 0.5, s * 0.1);
      g.fill();
      g.fillStyle = '#5c3a20';
      g.font = `800 ${Math.max(10, s * 0.28)}px sans-serif`;
      g.textAlign = 'center';
      g.fillText(`쉼터 ${rest + 1}`, X(l.x + 1.75), top - s * 0.52);
    }
    return;
  }
  // A bracket mushroom growing out of the bark; its flat top is the ledge.
  const color = SHELVES[i % SHELVES.length]!;
  const x0 = X(l.x);
  const x1 = X(l.x + l.w);
  g.fillStyle = 'rgba(40, 22, 10, 0.25)';
  g.beginPath();
  g.ellipse((x0 + x1) / 2, top + s * 0.42, (x1 - x0) / 2, s * 0.16, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x0, top);
  g.lineTo(x1, top);
  g.quadraticCurveTo(x1 + s * 0.05, top + s * 0.36, (x0 + x1) / 2, top + s * 0.38);
  g.quadraticCurveTo(x0 - s * 0.05, top + s * 0.36, x0, top);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.35)';
  g.fillRect(x0 + s * 0.08, top, x1 - x0 - s * 0.16, s * 0.07);
  g.fillStyle = 'rgba(120, 60, 20, 0.35)';
  for (let x = l.x + 0.35; x < l.x + l.w - 0.2; x += 0.55) {
    g.beginPath();
    g.arc(X(x), top + s * 0.18, s * 0.05, 0, Math.PI * 2);
    g.fill();
  }
}

function vine(
  g: CanvasRenderingContext2D,
  v: Vine,
  X: (x: number) => number,
  Y: (y: number) => number,
  s: number,
  t: number,
  still: boolean,
): void {
  const sway = (y: number) => (still ? 0 : Math.sin(t * 1.6 + y * 0.9) * s * 0.05);
  g.strokeStyle = '#3f7a2c';
  g.lineWidth = Math.max(2, s * 0.12);
  g.lineCap = 'round';
  g.beginPath();
  for (let y = v.from - 0.4; y <= v.to + 0.05; y += 0.2) {
    const px = X(v.x) + Math.sin(y * 2.4) * s * 0.07 + sway(y);
    if (y === v.from - 0.4) g.moveTo(px, Y(y));
    else g.lineTo(px, Y(y));
  }
  g.stroke();
  g.fillStyle = '#7dbb52';
  for (let y = v.from - 0.2; y < v.to; y += 0.55) {
    const side = Math.round(y * 1.8) % 2 ? 1 : -1;
    g.beginPath();
    g.ellipse(X(v.x) + side * s * 0.16 + sway(y), Y(y), s * 0.16, s * 0.08, side * 0.6, 0, Math.PI * 2);
    g.fill();
  }
}

function mix(a: string, b: string, k: number): string {
  const t = Math.min(1, Math.max(0, k));
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) + (((pb >> shift) & 255) - ((pa >> shift) & 255)) * t);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}
