// The 2D overlay above the Phaser canvas: name tags and particle bursts.
import { outdoorFromKey } from '../../shared/outdoor-catalog';
import { type Point, villageMap } from '../../shared/village';
import type { Game } from '../app';
import { type ActorArt, avatarSize } from './actor-art';
import { frameFor, SPRITES } from './atlas';
import { paintFishing } from './fishing-art';
import { outdoorFurnishingThumbnail } from './outdoor-furnishing-art';
import { paintGatherTool } from './resource-art';

export interface View {
  vw: number;
  vh: number;
  scale: number;
  cam: Point;
  focusMix: number;
  quiet: boolean;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export class PropsPainter {
  private c: CanvasRenderingContext2D | null = null;
  private art: ActorArt | null = null;
  private houseArt?: (canvas: HTMLCanvasElement, slot: number, roof: string) => void;
  private gridArt?: (key: string) => HTMLCanvasElement | null;
  private readonly outdoorPreviews = new Map<string, HTMLImageElement>();
  private readonly previewKeys = new WeakMap<HTMLCanvasElement, string>();

  setContext(context: CanvasRenderingContext2D): void {
    this.c = context;
  }

  private rr(x: number, y: number, w: number, h: number, r: number, color: string): void {
    const c = this.c!;
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }

  private ell(x: number, y: number, a: number, b: number, color: string): void {
    const c = this.c!;
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
    c.fill();
  }

  private text(s: string, x: number, y: number, size = 14, color = '#392b20'): void {
    const c = this.c!;
    c.textAlign = 'center';
    c.font = `700 ${size}px system-ui,sans-serif`;
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  private tag(s: string, x: number, y: number): void {
    const c = this.c!;
    c.font = '700 13px system-ui';
    const w = c.measureText(s).width + 20;
    this.rr(x - w / 2, y - 18, w, 24, 9, '#fff6da');
    this.text(s, x, y, 13);
  }

  private snooze(x: number, y: number, kind: string, t: number, quiet: boolean): void {
    const c = this.c!;
    const { w, h } = avatarSize(SPRITES[frameFor(kind)]!);
    for (let i = 0; i < 3; i++) {
      const rise = quiet ? (i + 1) * 0.22 : (t * 0.65 + i / 3) % 1;
      const zx = x + w * 0.27 + rise * 22;
      const zy = y - h * 0.64 - rise * 26;
      c.globalAlpha = quiet ? 1 : Math.min(1, rise * 9, (1 - rise) * 6);
      c.font = `700 ${Math.round(11 + rise * 8)}px system-ui,sans-serif`;
      c.textAlign = 'center';
      c.strokeStyle = '#514935';
      c.lineWidth = 2.5;
      c.lineJoin = 'round';
      c.strokeText('z', zx, zy);
      c.fillStyle = '#fff6da';
      c.fillText('z', zx, zy);
    }
    c.globalAlpha = 1;
  }

  private plant(x: number, y: number, ready: boolean): void {
    this.ell(x, y + 6, 13, 5, '#77633976');
    this.rr(x - 2, y - 20, 4, 22, 2, '#568a42');
    this.ell(x - 6, y - 13, 8, 4, '#74a348');
    this.ell(x + 6, y - 20, 8, 4, '#9ac855');
    if (ready) {
      this.ell(x, y - 4, 11, 13, '#f2a03d');
      this.ell(x - 4, y - 6, 4, 3, '#ffd17a');
      this.ell(x - 5, y - 15, 6, 4, '#71a13f');
      this.ell(x + 4, y - 17, 6, 4, '#72a85a');
    }
  }

  private flower(x: number, y: number, color = '#fff5d1'): void {
    for (let j = 0; j < 5; j++) {
      const a = j * Math.PI * 0.4;
      this.ell(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4.1, 4.1, color);
    }
    this.ell(x, y, 3, 3, '#f1a43c');
  }

  private pot(x: number, y: number): void {
    this.ell(x, y + 4, 13, 5, '#556c3b75');
    this.rr(x - 12, y - 12, 24, 16, 5, '#c7704e');
    this.rr(x - 14, y - 16, 28, 6, 4, '#e29365');
    this.rr(x - 1, y - 34, 3, 20, 1, '#699849');
    this.flower(x, y - 35, '#fff0bb');
  }

  private accessory(x: number, y: number, kind: string, k = 1): void {
    const c = this.c!;
    if (kind === 'leaf') {
      this.ell(x + 4 * k, y - 2 * k, 5 * k, 2.6 * k, '#73974d');
      this.ell(x - 2 * k, y, 4 * k, 2 * k, '#a4bb5a');
    } else if (kind === 'flower') this.flower(x + 2 * k, y, '#ffe8aa');
    else if (kind === 'glasses') {
      c.strokeStyle = '#5b4531';
      c.lineWidth = k * 1.4;
      for (const a of [-1, 1]) {
        c.beginPath();
        c.arc(x + a * 8 * k, y + 9 * k, 5 * k, 0, Math.PI * 2);
        c.stroke();
      }
      this.rr(x - 3 * k, y + 8 * k, 6 * k, k, k, '#5b4531');
    }
  }

  /** Paints reusable world sprites. The caller places their foot point in the depth-sorted scene. */
  stamp(context: CanvasRenderingContext2D, key: string, x: number, y: number): void {
    const previous = this.c;
    this.c = context;
    if (key === 'seed' || key === 'ripe') {
      if (key === 'seed') this.ell(x, y - 2, 20, 11, '#7453403b');
      this.plant(x, y, key === 'ripe');
    } else if (key === 'weed') {
      this.ell(x, y + 1, 12, 4, '#546c305c');
      const c = this.c!;
      for (const [dx, h, color] of [
        [-10, 9, '#779340'],
        [-6, 14, '#587e37'],
        [0, 19, '#85a63c'],
        [5, 16, '#638e37'],
        [11, 11, '#729438'],
      ] as const) {
        c.beginPath();
        c.moveTo(x - 1, y);
        c.quadraticCurveTo(x + dx * 0.94, y - h * 0.31, x + dx, y - h);
        c.quadraticCurveTo(x + dx * 0.18, y - h * 0.85, x + 3, y);
        c.fillStyle = color;
        c.fill();
      }
    } else if (key === 'planter') this.pot(x, y);
    else if (key === 'lamp') {
      this.rr(x - 2, y - 31, 4, 34, 2, '#5f6545');
      this.ell(x, y - 31, 7, 9, '#fff3ad');
      this.ell(x, y + 1, 9, 4, '#6f7a4488');
    } else this.accessory(x, y, key, 0.86);
    this.c = previous;
  }

  setHouseArt(draw: (canvas: HTMLCanvasElement, slot: number, roof: string) => void): void {
    this.houseArt = draw;
  }

  setGridArt(source: (key: string) => HTMLCanvasElement | null): void {
    this.gridArt = source;
  }

  itemPreview(canvas: HTMLCanvasElement, key: string): void {
    this.previewKeys.set(canvas, key);
    const outdoor = outdoorFromKey(key);
    if (outdoor) {
      const g = canvas.getContext('2d');
      const src = outdoorFurnishingThumbnail(outdoor);
      if (!g || !src) return;
      let img = this.outdoorPreviews.get(outdoor);
      if (!img) {
        img = new Image();
        img.src = src;
        this.outdoorPreviews.set(outdoor, img);
      }
      const ready = img;
      const draw = () => {
        if (this.previewKeys.get(canvas) !== key || ready.naturalWidth === 0) return;
        g.clearRect(0, 0, canvas.width, canvas.height);
        const size = Math.min(canvas.width, canvas.height);
        g.drawImage(ready, (canvas.width - size) / 2, (canvas.height - size) / 2, size, size);
      };
      if (ready.complete) draw();
      else ready.addEventListener('load', draw, { once: true });
      return;
    }
    const image = this.gridArt?.(key === 'tree' ? 'sapling' : key);
    const g = canvas.getContext('2d');
    if (!g || !image) return;
    // Grid stamps reserve transparent space above their grounded foot.
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(image, 64, 110, 128, 114, 17, 3, 94, 82);
  }

  housePreview(canvas: HTMLCanvasElement, slot: number, roof: string, decor: string): void {
    this.houseArt?.(canvas, slot, roof);
    const g = canvas.getContext('2d');
    if (g && (decor === 'planter' || decor === 'lamp')) {
      const planter = decor === 'planter' && this.gridArt?.('planter');
      if (planter) g.drawImage(planter, 82, 120, 92, 96, canvas.width * 0.7 - 16, canvas.height * 0.82 - 32, 32, 34);
      else this.stamp(g, decor, canvas.width * 0.75, canvas.height * 0.82);
    }
  }

  setAvatarArt(art: ActorArt): void {
    this.art = art;
  }

  /** Draws the same chosen shape and dye as the world sprite. */
  portrait(canvas: HTMLCanvasElement, kind: string, hat: string, color = ''): void {
    const key = frameFor(kind);
    const sprite = SPRITES[key]!;
    const previous = this.c;
    this.c = canvas.getContext('2d');
    const c = this.c!;
    c.clearRect(0, 0, canvas.width, canvas.height);
    const w = canvas.width * 0.58;
    const h = (w * sprite.h) / sprite.w;
    const x = (canvas.width - w) / 2;
    const y = (canvas.height - h) * 0.6;
    this.art?.portrait(c, key, color, x, y, w, h);
    this.accessory(x + w * 0.48, y + 10, hat, canvas.width / 80);
    this.c = previous;
  }

  paint(game: Game, view: View): void {
    const c = this.c;
    if (!c) return;
    c.clearRect(0, 0, view.vw, view.vh);
    c.save();
    c.scale(view.scale, view.scale);
    c.translate(-view.cam.x, -view.cam.y);

    for (const home of villageMap.homes) {
      const i = home.slot;
      const peer = [...game.peers.values()].find((m) => m.slot === i);
      const mine = i === game.slot;
      const tip = { x: home.door.x - 29, y: home.door.y - 156 };
      const publicHome = game.worldState?.homes?.find((m) => m && m.slot === i);
      const ownerName = peer?.name ?? publicHome?.name ?? '덱코';
      if (!mine && (peer?.busy || publicHome?.busy)) {
        this.tag(`${ownerName} · 일하는 중`, tip.x, tip.y);
      } else if (!mine && (peer || publicHome) && distance(game.p, home.door) < 280)
        this.tag(`${ownerName}의 집`, tip.x, tip.y);
    }

    if (!game.indoors && game.idle === 'sleeping') this.snooze(game.p.x, game.p.y, game.state.kind, game.t, view.quiet);
    else if (game.owner && !game.indoors && game.waveEnds > game.t) this.tag('안녕!', game.p.x, game.p.y - 65);

    if (!game.arriving && !game.indoors && game.idle !== 'sleeping' && game.tool === 'rod')
      paintFishing(c, game.p, game.heading, game.state.fishing, game.fishingReel, game.worldNow(), game.t, view.quiet);

    if (
      !game.arriving &&
      !game.indoors &&
      game.idle !== 'sleeping' &&
      (game.tool === 'axe' || game.tool === 'pickaxe')
    ) {
      const action = game.resourceSwing;
      const age = action ? game.t - action.at : 1;
      const dir = Math.sign(action && age < 0.45 ? action.point.x - game.p.x : game.heading.x) || 1;
      paintGatherTool(c, game.p, dir, game.tool === 'axe', age, view.quiet);
    }

    if (game.target && game.idle !== 'going-home') {
      const g = game.route.at(-1) ?? game.target.goal;
      const zz = 0.77 + 0.23 * Math.sin(game.t * 7) ** 2;
      c.strokeStyle = '#fff7d7';
      c.lineWidth = 2.5;
      c.beginPath();
      c.ellipse(g.x, g.y, 10 * zz, 6 * zz, 0, 0, Math.PI * 2);
      c.stroke();
    }

    if (!view.quiet) {
      for (const f of game.fx) {
        const q = f.life / f.duration;
        c.globalAlpha = 1 - q;
        this.ell(
          f.x + f.dx * q,
          f.y + f.dy * q - 17 * Math.sin(Math.PI * q),
          f.kind === 'water' ? 2.3 : 3.4,
          3.4,
          f.kind === 'water' ? '#aaf4ee' : f.kind === 'stone' ? '#c0c4b4' : f.kind === 'wood' ? '#dabb88' : '#fff1a6',
        );
        c.globalAlpha = 1;
      }
    }

    for (const m of game.peers.values()) {
      if (m.busy || m.drawX == null || m.drawY == null) continue;
      if (m.sleeping) this.snooze(m.drawX, m.drawY, m.kind, game.t, view.quiet);
      if (distance(game.p, { x: m.drawX, y: m.drawY }) >= 310) continue;
      this.tag(m.name, m.drawX, m.drawY - 62);
      if (m.spoke && m.spoke.until > game.t) this.tag(m.spoke.text.slice(0, 24), m.drawX!, m.drawY! - 88);
    }

    c.restore();
  }
}
