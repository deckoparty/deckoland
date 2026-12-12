// The Phaser scene: tiled terrain, depth-sorted actors, the zoom into the home cutaway,
// and the per-frame simulation step (movement, camera, effects). HUD lives in the DOM.
import Phaser from 'phaser';
import { avatarColor } from '../../shared/avatar';
import { CLIMB_COURSE, CLIMB_NPC, CLIMB_REWARD, stepClimb } from '../../shared/climb';
import { CART_SPEED } from '../../shared/content';
import { CELL_H, CELL_W, cellCenter } from '../../shared/grid';
import { HUT_ACORNS, stepHut } from '../../shared/hut';
import { HARBOR, HARBOR_BOAT } from '../../shared/island';
import { houseMailbox } from '../../shared/mail';
import { chameleonColor, stepColor } from '../../shared/pet';
import { type Point, villageMap } from '../../shared/village';
import type { Game } from '../app';
import { APP_MODE } from '../desktop';
import { moveAgainstObstacles } from '../movement';
import type { Input } from '../ui/input';
import { visibleLine } from '../world';
import { ActorArt, actorFoot, actorTexture, avatarSize } from './actor-art';
import { anglingPose } from './angling-pose';
import { DESK_FRAME, frameFor, IMAGES, type ImageKey, SPRITES } from './atlas';
import { wingAt } from './butterflies';
import { VillageCamera } from './camera';
import { cartAnchors, paintCart } from './cart-art';
import { type ClimbPeer, ClimbView } from './climb-view';
import { Footpath } from './footpath';
import { GardenPainter } from './garden';
import { bakeTools, type HeldTool, TOOL_GRIP, TOOL_SIZE, toolPose } from './held-tool-art';
import { HutView } from './hut-view';
import { Landscape, MEADOW_TEXTURE } from './landscape';
import { paintPetGraphics } from './pet-art';
import type { PropsPainter } from './props';
import { SnowTrail, snowyFooting } from './snow-trail';
import type { Atmosphere, Sky } from './weather';
import { STAMP_FOOT } from './world-art';

export interface Client {
  game: Game;
  painter: PropsPainter;
  atmosphere: Atmosphere;
  input: Input;
  /** Throttled DOM refresh; also runs the periodic server sync. */
  refreshHud(now: number, sky: Sky): void;
}

interface Actor {
  shadow: Phaser.GameObjects.Image;
  face: Phaser.GameObjects.Image;
  image: Phaser.GameObjects.Image;
  hat: Phaser.GameObjects.Image;
  held: Phaser.GameObjects.Image;
  cartBack: Phaser.GameObjects.Image;
  cartFront: Phaser.GameObjects.Image;
  /** The baby chameleon on the head, redrawn every frame. */
  pet: Phaser.GameObjects.Graphics;
  /** The chameleon's colour as shown; it eases towards its target. */
  petColor: string;
  left: boolean;
  stride: number;
  turnDistance: number;
  walkWeight: number;
}

type SourceImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

const SPEED = 184;
const HOP_SECONDS = 0.23;

/** A stable small number per actor so pets do not flick their tongues in unison. */
function petSeed(id: string): number {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 997;
  return n;
}
const CART_FRAMES = 8;
const CART_W = 160;
const CART_H = 104;
const CART_SIZE = 104;
const CART_SEAT = cartAnchors(CART_SIZE).seat;
/** A rider is drawn a little smaller so the whole cart stays readable around them. */
const RIDER_SCALE = 0.86;
const FOCUS_DEPTH = 6000;

export class VillageScene extends Phaser.Scene {
  private readonly client: Client;
  private vw = 1;
  private vh = 1;
  /** Current camera zoom: the base fit, pushed toward the home cutaway while focusing. */
  zoom = 1;
  private readonly cameraMotion: VillageCamera;
  private cam: Point = { x: 0, y: 0 };
  private images: Partial<Record<ImageKey, SourceImage>> = {};
  private actors = new Map<string, Actor>();
  /** The sky from the last frame; pets take their colour from it. */
  private sky!: Sky;
  private roomLayers: Phaser.GameObjects.Image[][] = [];
  private last = performance.now();
  private idleStall = 0;
  private attemptedJump?: number;
  private footpath!: Footpath;
  private wallContact = false;
  private wallGap = Infinity;
  private wallLean = 0;
  private lastMoveHit = false;
  private bumpDirection = 0;
  private bumpAge = Infinity;
  private hudAt = 0;
  private starting = true;
  private boot = document.getElementById('loading');
  private travel: Point = { x: 0, y: 0 };
  private hover: { screen: Point; at: number } | null = null;
  private snapView = true;
  private density = 1;
  private garden!: GardenPainter;
  private outdoorHighlight!: Phaser.GameObjects.Graphics;
  private outdoorKey = '';
  private art!: ActorArt;
  private grab: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  /** App window: the Decko sitting at its desk can be dragged out of the window to go for a walk. */
  private houseDrag: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private houseDecko = { x: 0, y: 0, w: 0, h: 0 };
  private mood: { kind: 'happy' | 'dizzy'; from: number; until: number } | null = null;
  private shake = { last: 0, dir: 0, turns: 0, at: 0 };
  private emote!: Phaser.GameObjects.Text;
  private spring = 0;
  private springSpeed = 0;
  private pull = 0;
  private landscape!: Landscape;
  private snowTrail!: SnowTrail;
  private hutView: HutView | null = null;
  private climbView: ClimbView | null = null;
  private climbShown = false;
  private climbEndAt = 0;
  private climbLabel = '';
  /** Other climbers on the tree, eased between their reports; portraits cached by look. */
  private climbPeers = new Map<string, ClimbPeer>();
  private climbSprites = new Map<string, HTMLCanvasElement>();
  private squirrelSaid: string | null = null;
  private hutShown = false;
  private hutEndAt = 0;
  private hutLabel = '';
  private decorations: Phaser.GameObjects.Image[] = [];
  private postboxes: Phaser.GameObjects.Image[] = [];
  private newLetter!: Phaser.GameObjects.Graphics;
  /** Night mode: a dark backdrop behind the lit home cutaway. */
  private nightWash?: Phaser.GameObjects.Rectangle;

  constructor(client: Client) {
    super({ key: 'village' });
    this.client = client;
    this.cameraMotion = new VillageCamera(villageMap.bounds, client.game.p);
  }

  private get focusMix(): number {
    return this.cameraMotion.focusMix;
  }

  get view() {
    return {
      vw: this.vw,
      vh: this.vh,
      scale: this.zoom,
      cam: this.cam,
      focusMix: this.focusMix,
      quiet: this.quiet(),
    };
  }

  private get app(): Game {
    return this.client.game;
  }

  /** Shared villages: everyone else on the tree, easing toward the spot they last reported. */
  private climbOthers(dt: number): ClimbPeer[] {
    const game = this.app;
    const ease = this.quiet() ? 1 : 1 - Math.exp(-dt * 14);
    const seen = new Set<string>();
    for (const m of game.peers.values()) {
      if (!m.climb || m.busy) continue;
      seen.add(m.id);
      const look = `${m.kind}|${m.accessory}|${m.color}`;
      let sprite = this.climbSprites.get(look);
      if (!sprite) {
        sprite = document.createElement('canvas');
        sprite.width = sprite.height = 128;
        this.client.painter.portrait(sprite, m.kind, m.accessory, m.color);
        this.climbSprites.set(look, sprite);
      }
      const old = this.climbPeers.get(m.id);
      const x = old ? old.x + (m.climb.x - old.x) * ease : m.climb.x;
      const y = old ? old.y + (m.climb.y - old.y) * ease : m.climb.y;
      const face = old && Math.abs(m.climb.x - old.x) > 0.02 ? (m.climb.x > old.x ? 1 : -1) : (old?.face ?? 1);
      this.climbPeers.set(m.id, { name: m.name, x, y, face, sprite });
    }
    for (const id of this.climbPeers.keys()) if (!seen.has(id)) this.climbPeers.delete(id);
    return [...this.climbPeers.values()];
  }

  /** The snake hut runs over the world: same keys, stick and pad, its own canvas. */
  /** The acorn tree climb, also over the world: move, jump and climb with keys, stick or pad. */
  private updateClimb(dt: number): void {
    const game = this.app;
    const room = document.getElementById('climb')!;
    const run = game.climb;
    if (!run) {
      room.hidden = true;
      document.body.removeAttribute('data-climb');
      this.climbShown = false;
      return;
    }
    if (!this.climbShown) {
      this.climbShown = true;
      this.climbEndAt = 0;
      room.hidden = false;
      document.body.setAttribute('data-climb', '');
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      this.client.painter.portrait(sprite, game.state.kind, game.state.accessory, game.state.color);
      this.climbView = new ClimbView(document.getElementById('climbCanvas') as HTMLCanvasElement, sprite);
    }
    const input = this.client.input;
    const right = +(input.keys.has('d') || input.keys.has('arrowright'));
    const left = +(input.keys.has('a') || input.keys.has('arrowleft'));
    const down = +(input.keys.has('s') || input.keys.has('arrowdown'));
    const up = +(input.keys.has('w') || input.keys.has('arrowup'));
    const axis = input.movePad ?? input.gamePad;
    const stick = axis && Math.hypot(axis.x, axis.y) > 0.3 ? axis : null;
    if (!game.modal)
      stepClimb(run, { x: stick ? stick.x : right - left, y: stick ? -stick.y : up - down, jump: input.jumpHeld }, dt);
    this.climbView?.draw(run, game.t, dt, this.quiet(), this.climbOthers(dt));
    const height = Math.max(0, Math.floor(run.y));
    const rests = CLIMB_COURSE.rests.length;
    const label =
      run.status === 'done'
        ? '꼭대기 도착!'
        : `${height}m / ${Math.round(CLIMB_COURSE.top)}m · 쉼터 ${run.rest}/${rests}`;
    if (label !== this.climbLabel) {
      this.climbLabel = label;
      document.getElementById('climbHeight')!.textContent = label;
    }
    if (run.status === 'done') {
      if (!this.climbEndAt) this.climbEndAt = game.t;
      else if (game.t - this.climbEndAt > 1.4) game.leaveClimb();
    }
  }

  /** Dami's speech bubble follows the squirrel on screen while it talks. */
  private updateSquirrel(): void {
    const game = this.app;
    game.quietSquirrel();
    const bubble = document.getElementById('squirrelBubble')!;
    const talk = game.squirrelTalk;
    if (talk !== this.squirrelSaid) {
      this.squirrelSaid = talk;
      bubble.hidden = !talk;
      if (talk) {
        document.getElementById('squirrelLine')!.textContent = {
          ask: '꼭대기에 황금 도토리가 있어!\n올라가 볼래?',
          rules: `↑ 점프, 덩굴 앞에선 ↑로 타기.\n금 간 버섯은 밟으면 곧 무너져.\n꼭대기에 닿으면 ${CLIMB_REWARD}코인!`,
          solo: '나무 오르기는 혼자 마을에서만 돼!',
        }[talk];
        document.getElementById('climbStart')!.hidden = talk === 'solo';
        document.getElementById('climbRules')!.hidden = talk !== 'ask';
        document.getElementById('climbLater')!.textContent = talk === 'solo' ? '알았어' : '다음에';
      }
    }
    if (!talk) return;
    // Anchor the tail above the squirrel's head, kept inside the screen.
    const x = (CLIMB_NPC.x - 44 - this.cam.x) * this.zoom;
    const y = (CLIMB_NPC.y - 66 - this.cam.y) * this.zoom;
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const left = Math.max(8, Math.min(this.vw - w - 8, x - w / 2));
    const top = Math.max(8, y - h - 10);
    bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    bubble.style.setProperty('--tail', `${Math.round(Math.max(18, Math.min(w - 18, x - left)))}px`);
  }

  private updateHut(dt: number): void {
    const game = this.app;
    const room = document.getElementById('hut')!;
    const run = game.hut;
    if (!run) {
      room.hidden = true;
      document.body.removeAttribute('data-hut');
      this.hutShown = false;
      return;
    }
    if (!this.hutShown) {
      this.hutShown = true;
      this.hutEndAt = 0;
      room.hidden = false;
      document.body.setAttribute('data-hut', '');
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      this.client.painter.portrait(sprite, game.state.kind, game.state.accessory, game.state.color);
      this.hutView = new HutView(document.getElementById('hutCanvas') as HTMLCanvasElement, sprite);
    }
    const input = this.client.input;
    const right = +(input.keys.has('d') || input.keys.has('arrowright'));
    const left = +(input.keys.has('a') || input.keys.has('arrowleft'));
    const down = +(input.keys.has('s') || input.keys.has('arrowdown'));
    const up = +(input.keys.has('w') || input.keys.has('arrowup'));
    const axis = input.movePad ?? input.gamePad;
    const dir = axis && Math.hypot(axis.x, axis.y) > 0.3 ? axis : { x: right - left, y: down - up };
    if (!game.modal) stepHut(run, dir, dt);
    this.hutView?.draw(run, game.t, this.quiet());
    const label =
      run.status === 'caught'
        ? '뱀에게 잡혔어요!'
        : run.status === 'escaped'
          ? '탈출 성공!'
          : run.acorns.length
            ? `도토리 ${HUT_ACORNS - run.acorns.length}/${HUT_ACORNS}`
            : '입구로 돌아가요!';
    if (label !== this.hutLabel) {
      this.hutLabel = label;
      document.getElementById('hutAcorns')!.textContent = label;
    }
    if (run.status !== 'play') {
      if (!this.hutEndAt) this.hutEndAt = game.t;
      else if (game.t - this.hutEndAt > 1.1) game.leaveHut();
    }
  }

  private quiet(): boolean {
    return this.app.state.lowMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  preload(): void {
    for (const [key, url] of Object.entries(IMAGES)) this.load.image(key, url);
  }

  /** Which renderer is active (the visible world currently uses Canvas). */
  rendererName(): 'webgl' | 'canvas' | 'other' {
    const type = this.game.config.renderType;
    return type === Phaser.WEBGL ? 'webgl' : type === Phaser.CANVAS ? 'canvas' : 'other';
  }

  /** Source sizes of the loaded images, for checks that every asset really loaded. */
  visibleHomeTextures(): (string | null)[] {
    return this.landscape?.visibleHomeTextures() ?? [];
  }

  visibleHomes(): number[] {
    return this.landscape?.visibleHomes() ?? [];
  }

  imageSizes(): Record<string, { w: number; h: number }> {
    const out: Record<string, { w: number; h: number }> = {};
    for (const key of [...Object.keys(IMAGES), MEADOW_TEXTURE]) {
      const source = this.textures.get(key).getSourceImage() as SourceImage;
      out[key] = { w: source.width, h: source.height };
    }
    return out;
  }

  create(): void {
    for (const key of Object.keys(IMAGES) as ImageKey[])
      this.images[key] = this.textures.get(key).getSourceImage() as SourceImage;
    this.art = new ActorArt(this.textures, this.images);
    this.client.painter.setAvatarArt(this.art);
    bakeTools(this.textures);
    this.buildStamps();

    this.landscape = new Landscape(this, this.app.layout.terrain, this.app.season);
    this.snowTrail = new SnowTrail(this);
    this.footpath = new Footpath(this);
    this.client.painter.setHouseArt((canvas, slot, roof, shape) =>
      this.landscape.housePreview(canvas, slot, roof, shape),
    );
    this.client.painter.setGridArt((key) => {
      const texture = `${this.app.gearMode ? 'a-' : ''}grid-${key}`;
      return this.textures.exists(texture) ? (this.textures.get(texture).getSourceImage() as HTMLCanvasElement) : null;
    });
    this.garden = new GardenPainter(this);
    this.outdoorHighlight = this.add.graphics().setDepth(FOCUS_DEPTH - 2);
    this.postboxes = villageMap.homes.map((home) => {
      const box = houseMailbox(home.door);
      return this.add
        .image(box.x, box.y, 'grid-mailbox')
        .setDisplaySize(128, 128)
        .setOrigin(0.5, STAMP_FOOT)
        .setDepth(box.y + 0.25)
        .setVisible(false);
    });
    if (APP_MODE)
      this.nightWash = this.add
        .rectangle(-6000, -6000, 12000, 12000, 0x010208, 0.96)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(FOCUS_DEPTH - 0.5)
        .setVisible(false);
    this.newLetter = this.add.graphics().setDepth(FOCUS_DEPTH - 1);
    this.newLetter
      .fillStyle(0xffe3a5)
      .fillRoundedRect(-11, -7, 22, 14, 3)
      .lineStyle(1.4, 0x674638)
      .strokeRoundedRect(-11, -7, 22, 14, 3)
      .beginPath()
      .moveTo(-9, -5)
      .lineTo(0, 1)
      .lineTo(9, -5)
      .strokePath();
    this.newLetter.setVisible(false);
    this.emote = this.add
      .text(0, 0, '', {
        fontFamily: 'sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#e0533a',
        stroke: '#fff7e8',
        strokeThickness: 4,
      })
      .setResolution(4)
      .setOrigin(0.5, 1)
      .setDepth(FOCUS_DEPTH + 4)
      .setVisible(false);
    this.bindAvatarTouch();
    this.bindHouseDrag();
    this.game.canvas.tabIndex = 0;
    this.game.canvas.setAttribute('aria-label', '덱코랜드. 방향키로 걸어요. E 키로 행동하고 / 키로 채팅을 열어요.');
    // Phaser dispatches a touch on press, before we know whether it is a tap or a stick drag.
    const canvas = this.game.canvas;
    const touch = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || event.button || this.grab || this.houseDrag) return;
      const bounds = canvas.getBoundingClientRect();
      const point = {
        x: this.cam.x + (event.clientX - bounds.left) / this.zoom,
        y: this.cam.y + (event.clientY - bounds.top) / this.zoom,
      };
      this.client.input.worldTouch(event, canvas, () => {
        canvas.focus({ preventScroll: true });
        this.tap(point);
      });
    };
    canvas.addEventListener('pointerdown', touch);
    this.events.once('shutdown', () => canvas.removeEventListener('pointerdown', touch));
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch || this.grab || this.app.friendChat) return;
      if ((pointer.event && (pointer.event as MouseEvent).button > 0) || pointer.rightButtonDown()) return;
      this.game.canvas.focus({ preventScroll: true });
      this.tap({
        x: this.cam.x + pointer.x / (this.zoom * this.density),
        y: this.cam.y + pointer.y / (this.zoom * this.density),
      });
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) return;
      this.hover = { screen: { x: pointer.x, y: pointer.y }, at: this.app.t };
    });
    this.buildRooms();
    this.resize();
    const observer = new ResizeObserver(this.resize);
    observer.observe(document.getElementById('stage')!);
    window.addEventListener('resize', this.resize);
    const stopHiddenWalk = this.bindHiddenWalk();
    this.events.once('shutdown', () => {
      observer.disconnect();
      window.removeEventListener('resize', this.resize);
      stopHiddenWalk();
    });
  }

  private bindAvatarTouch(): void {
    const canvas = this.game.canvas;
    const down = (event: PointerEvent) => {
      if (
        event.button ||
        this.grab ||
        this.app.tool !== 'hand' ||
        this.app.farmSelection ||
        this.app.outdoorMode ||
        this.app.indoors ||
        this.app.arriving ||
        this.app.modal ||
        this.app.friendChat
      )
        return;
      const b = canvas.getBoundingClientRect();
      const x = this.cam.x + (event.clientX - b.left) / this.zoom;
      const y = this.cam.y + (event.clientY - b.top) / this.zoom;
      if (this.app.mailboxAt({ x, y }) !== null) return;
      const size = avatarSize(SPRITES[frameFor(this.app.state.kind)]!);
      const p = this.app.p;
      if (Math.abs(x - p.x) > size.w * 0.48 || y > p.y + 1 || y < p.y - size.h) return;
      const id = event.pointerId;
      this.grab = { id, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
      this.app.stopRoute();
      canvas.setPointerCapture(id);
      this.app.cancelFishing();
      canvas.focus({ preventScroll: true });
      canvas.style.cursor = 'grabbing';
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      if (this.grab?.id !== event.pointerId) return;
      this.grab.dx = (event.clientX - this.grab.x) / this.zoom;
      this.grab.dy = (event.clientY - this.grab.y) / this.zoom;
    };
    const up = (event: PointerEvent) => {
      if (this.grab?.id !== event.pointerId) return;
      this.grab = null;
      canvas.style.cursor = '';
      // On a quick tap there may not have been a render frame between the press and release.
      if (!this.quiet() && this.spring < 0.08) this.spring = 0.13;
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      canvas.addEventListener(event, up);
    this.events.once('shutdown', () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
        canvas.removeEventListener(event, up);
    });
  }

  private setMood(kind: 'happy' | 'dizzy', seconds: number): void {
    const t = this.app.t;
    this.mood = { kind, from: t, until: t + seconds };
  }

  // Wagging the Decko side to side a few times makes it dizzy.
  private noteShake(x: number): void {
    const now = performance.now();
    const sh = this.shake;
    const step = x - sh.last;
    sh.last = x;
    if (Math.abs(step) < 4) return;
    const dir = Math.sign(step);
    if (now - sh.at > 600) sh.turns = 0;
    if (sh.dir && dir !== sh.dir) {
      sh.turns += 1;
      sh.at = now;
      if (sh.turns >= 5) {
        sh.turns = 0;
        this.setMood('dizzy', 2.6);
      }
    }
    sh.dir = dir;
  }

  /** Where a world point lands on the screen, for HUD bubbles that sit next to things. */
  toScreen(x: number, y: number): Point {
    const b = this.game.canvas.getBoundingClientRect();
    return { x: b.left + (x - this.cam.x) * this.zoom, y: b.top + (y - this.cam.y) * this.zoom };
  }

  private bindHouseDrag(): void {
    if (!APP_MODE) return;
    const canvas = this.game.canvas;
    const worldAt = (event: PointerEvent): Point => {
      const b = canvas.getBoundingClientRect();
      return {
        x: this.cam.x + (event.clientX - b.left) / this.zoom,
        y: this.cam.y + (event.clientY - b.top) / this.zoom,
      };
    };
    const onDecko = (event: PointerEvent): boolean => {
      const { x: px, y: py, w, h } = this.houseDecko;
      const g = worldAt(event);
      return Math.abs(g.x - px) < w * 0.6 && g.y < py + 6 && g.y > py - h;
    };
    const outside = (event: PointerEvent): boolean => {
      const b = canvas.getBoundingClientRect();
      return event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom;
    };
    const finish = (event: PointerEvent, leave: boolean): void => {
      const drag = this.houseDrag;
      if (drag?.id !== event.pointerId) return;
      this.houseDrag = null;
      canvas.style.cursor = '';
      if (leave) this.app.walkOut?.();
    };
    const down = (event: PointerEvent) => {
      if (event.button || this.houseDrag || !this.app.indoors || this.app.modal || this.app.arriving) return;
      if (!onDecko(event)) return;
      this.houseDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
      this.shake = { last: event.clientX, dir: 0, turns: 0, at: performance.now() };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      const drag = this.houseDrag;
      if (!drag) {
        if (!event.buttons) canvas.style.cursor = this.app.indoors && onDecko(event) ? 'grab' : '';
        return;
      }
      if (drag.id !== event.pointerId) return;
      drag.dx = (event.clientX - drag.x) / this.zoom;
      drag.dy = (event.clientY - drag.y) / this.zoom;
      this.noteShake(event.clientX);
      // Pulled clear of the window: off it goes.
      if (outside(event) && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 40) finish(event, true);
    };
    const up = (event: PointerEvent) => {
      const drag = this.houseDrag;
      if (drag?.id !== event.pointerId) return;
      const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
      const released = event.type === 'pointerup';
      const leave = released && (moved > 90 || outside(event));
      // A cancelled touch neither pats the Decko nor sends it out.
      if (released && !leave && this.mood?.kind !== 'dizzy') this.setMood('happy', moved < 8 ? 1.8 : 1.1);
      finish(event, leave);
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    this.events.once('shutdown', () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    });
  }

  enter(): void {
    this.app.resetIdle();
    this.footpath.reset();
    this.snapView = true;
    if (!this.quiet() && !APP_MODE) this.cameras.main.fadeIn(320, 36, 72, 68);
    this.game.canvas.focus({ preventScroll: true });
  }

  /** A tap on the ground: refuse other homes, water and locked spots, or walk there. */
  private tap(g: Point): void {
    const game = this.app;
    if (game.modal || game.indoors || game.arriving) return;
    if (game.outdoorMode) return void game.tapLand(g);
    if (
      g.x >= HARBOR_BOAT.x &&
      g.x <= HARBOR_BOAT.x + HARBOR_BOAT.w &&
      g.y >= HARBOR_BOAT.y &&
      g.y <= HARBOR_BOAT.y + HARBOR_BOAT.h
    ) {
      if (game.near() === 'harbor') game.harborAction?.();
      else game.go(HARBOR, () => game.harborAction?.());
      return;
    }
    if (this.landscape.shopHit(g)) return void game.visitShop();
    if (game.tapMailbox(g)) return;
    if (game.tool === 'hand' && !game.farmSelection) {
      const wing = wingAt(game, g, this.quiet());
      if (wing) return void game.go(wing);
    }
    if (game.tapLand(g)) return;
    for (const [i, h] of villageMap.homes.entries()) {
      if (i !== game.slot && Math.hypot(h.door.x - g.x, h.door.y - g.y) < 27) {
        game.notice('다른 덱코의 집에는 들어갈 수 없어요.');
        return;
      }
    }
    const spot = Object.keys(game.places)
      .filter((k) => k !== 'pot' || (game.state.bought && !game.state.potted))
      .find((k) => Math.hypot(game.places[k]!.x - g.x, game.places[k]!.y - g.y) < 26);
    if (!spot && game.layout.walking.isWater(g.x, g.y)) {
      game.notice('물 위로는 걸을 수 없어요.');
      return;
    }
    game.go(spot ? game.places[spot]! : g);
  }

  private buildRooms(): void {
    const src = this.images.cutaway;
    if (!src?.width) return;
    // Keep the painted interior and desk; give the cutaway the same natural palette as the new exterior.
    const art = this.textures.createCanvas('cutaway-slate', src.width, src.height)!;
    const g = art.getContext();
    g.drawImage(src, 0, 0);
    const pixels = g.getImageData(0, 0, src.width, src.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      if (!pixels.data[i + 3]) continue;
      const r = pixels.data[i]!;
      const green = pixels.data[i + 1]!;
      const b = pixels.data[i + 2]!;
      const light = 0.27 * r + 0.59 * green + 0.14 * b;
      const roof =
        i < src.width * src.height * 4 * 0.58
          ? Math.max(0, Math.min(1, (r - green - 0.45 * (green - b) - 39) / 29))
          : 0;
      const level = (light - 116) * 0.43;
      pixels.data[i] = (r * 0.76 + light * 0.24) * (1 - roof) + (81 + level) * roof;
      pixels.data[i + 1] = (green * 0.76 + light * 0.24) * (1 - roof) + (99 + level) * roof;
      pixels.data[i + 2] = (b * 0.76 + light * 0.24) * (1 - roof) + (92 + level) * roof;
    }
    g.putImageData(pixels, 0, 0);
    art.add('desk', 0, ...DESK_FRAME);
    art.refresh();
    for (const room of villageMap.rooms) {
      const r = { x: room.cx - 107, y: room.cy - 114, w: 214, h: 228 };
      const homeW = r.w + 16;
      const homeH = r.h + 18;
      const home = this.add
        .image(r.x - 8, r.y - 8, art.key, '__BASE')
        .setOrigin(0)
        .setDisplaySize(homeW, homeH)
        .setDepth(FOCUS_DEPTH + 1)
        .setVisible(false);
      const desk = this.add
        .image(r.x, r.y, art.key, 'desk')
        .setOrigin(0)
        .setDisplaySize((homeW * DESK_FRAME[2]) / src.width, (homeH * DESK_FRAME[3]) / src.height)
        .setPosition(r.x - 8 + (homeW * DESK_FRAME[0]) / src.width, r.y - 8 + (homeH * DESK_FRAME[1]) / src.height)
        .setDepth(FOCUS_DEPTH + 3)
        .setVisible(false);
      this.roomLayers.push([home, desk]);
    }
  }

  private frameCamera(room: { cx: number; cy: number }): void {
    const { cam, scale } = this.cameraMotion.frame(
      this.vw,
      this.vh,
      { x: room.cx, y: room.cy },
      this.app.gearMode && this.app.state.cameraRange !== 'wide',
      APP_MODE,
    );
    this.cam = cam;
    this.zoom = scale;
    this.cameras.main
      .setZoom(this.zoom * this.density)
      .centerOn(cam.x + this.vw / (2 * scale), cam.y + this.vh / (2 * scale));
  }

  resize = (): void => {
    const stage = document.getElementById('stage')!;
    const density = Math.max(1, Math.min(Math.round(devicePixelRatio || 1), 2));
    if (stage.clientWidth === this.vw && stage.clientHeight === this.vh && density === this.density) return;
    this.vw = stage.clientWidth;
    this.vh = stage.clientHeight;
    this.density = density;
    this.scale.resize(this.vw * density, this.vh * density);
    this.frameCamera(villageMap.rooms[this.app.slot] ?? villageMap.rooms[0]!);
    const world = this.game.canvas.getContext('2d');
    if (world) world.imageSmoothingQuality = 'high';
    const overlay = document.getElementById('props') as HTMLCanvasElement;
    overlay.width = this.vw * density;
    overlay.height = this.vh * density;
    const context = overlay.getContext('2d')!;
    context.setTransform(density, 0, 0, density, 0, 0);
    this.client.painter.setContext(context);
  };

  private buildStamps(): void {
    const texture = this.textures.createCanvas('contact-shadow', 64, 32)!;
    const g = texture.getContext();
    g.save();
    g.translate(32, 16);
    g.scale(1, 0.5);
    const ink = g.createRadialGradient(0, 0, 3, 0, 0, 32);
    ink.addColorStop(0, '#42442d78');
    ink.addColorStop(0.48, '#45503350');
    ink.addColorStop(1, '#45503300');
    g.fillStyle = ink;
    g.fillRect(-32, -32, 64, 64);
    g.restore();
    texture.refresh();
    for (const key of ['seed', 'ripe', 'weed', 'planter', 'lamp', 'leaf', 'flower']) {
      const stamp = this.textures.createCanvas(`stamp-${key}`, 128, 128)!;
      const ctx = stamp.getContext();
      ctx.scale(2, 2);
      this.client.painter.stamp(ctx, key, 32, ['leaf', 'flower'].includes(key) ? 32 : 48);
      stamp.refresh();
    }
    // The rider sits inside the acorn cup: its open top is drawn behind them, the cup wall, wheels and
    // pedal crank in front. The front layer has one frame per 45° so the crank visibly goes round.
    for (const [key, part, spin] of [
      ['cart-back', 'back', 0] as const,
      ...Array.from(
        { length: CART_FRAMES },
        (_, i) => [`cart-front-${i}`, 'front', (i * Math.PI * 2) / CART_FRAMES] as const,
      ),
    ]) {
      const cart = this.textures.createCanvas(key, CART_W * 2, CART_H * 2)!;
      const ctx = cart.getContext();
      ctx.scale(2, 2);
      paintCart(ctx, CART_W / 2, CART_H - 2, CART_SIZE, spin, part);
      cart.refresh();
    }
    this.decorations = villageMap.homes.map(({ decor: { x, y } }) =>
      this.add.image(x, y, 'stamp-planter').setOrigin(0.5, 0.75).setDisplaySize(64, 64).setDepth(y),
    );
  }

  private actor(id: string): Actor {
    let a = this.actors.get(id);
    if (!a) {
      const shadow = this.add.image(0, 0, 'contact-shadow');
      const sprite = this.art.sprite('red', '');
      const image = this.add.image(0, 0, sprite.body, actorTexture('red'));
      const face = this.add.image(0, 0, sprite.face);
      const hat = this.add.image(0, 0, 'stamp-leaf').setDisplaySize(64, 64);
      const held = this.add.image(0, 0, 'held-hoe').setOrigin(TOOL_GRIP.x, TOOL_GRIP.y).setVisible(false);
      const cartBack = this.add
        .image(0, 0, 'cart-back')
        .setOrigin(0.5, (CART_H - 2) / CART_H)
        .setDisplaySize(CART_W, CART_H)
        .setVisible(false);
      const cartFront = this.add
        .image(0, 0, 'cart-front-0')
        .setOrigin(0.5, (CART_H - 2) / CART_H)
        .setDisplaySize(CART_W, CART_H)
        .setVisible(false);
      const pet = this.add.graphics().setVisible(false);
      a = {
        shadow,
        image,
        face,
        hat,
        held,
        cartBack,
        cartFront,
        pet,
        petColor: '',
        left: false,
        stride: 0,
        turnDistance: 0,
        walkWeight: 0,
      };
      this.actors.set(id, a);
    }
    return a;
  }

  private showActor(
    id: string,
    x: number,
    y: number,
    kind: string,
    color: string,
    step: Point,
    accessory = 'none',
    rest = 0,
    sleeping = false,
    angling = 0,
    fishingDirection?: number,
    dt = 0,
    riding = false,
    pet = false,
    lift = 0,
  ): void {
    const a = this.actor(id);
    const ground = y;
    const footX = x;
    const key = frameFor(kind);
    const s = SPRITES[key]!;
    const distance = Math.hypot(step.x, step.y);
    if (fishingDirection && Math.abs(fishingDirection) > 5) a.left = fishingDirection < 0;
    // Feet can move north or south without turning the face away from the player.
    if (Math.abs(step.x) > Math.max(0.08, Math.abs(step.y) * 0.13)) {
      a.turnDistance = Math.sign(a.turnDistance) === Math.sign(step.x) ? a.turnDistance + step.x : step.x;
      if (Math.abs(a.turnDistance) >= 4.5) a.left = step.x < 0;
    } else a.turnDistance = 0;
    if (distance > 0.08) a.stride += (distance * Math.PI) / 32;
    const quiet = this.quiet();
    // One step per 32 world pixels, independent of display refresh.
    const moving =
      quiet || distance < 0.08 ? 0 : Math.min(1, distance / (Math.max(0.001, dt || this.game.loop.delta / 1000) * 105));
    if (id === 'player' && !quiet) a.walkWeight += (moving - a.walkWeight) * (1 - Math.exp(-dt * (moving ? 24 : 17)));
    else a.walkWeight = moving;
    const sway = riding ? 0 : Math.sin(a.stride) * a.walkWeight;
    // In the cart the feet keep alternating as pedalling while the body stays still in the cup.
    const pedal = riding ? Math.sin(a.stride * 1.3) * a.walkWeight : sway;
    const stepFrame = pedal > 0.32 ? 1 : pedal < -0.32 ? 2 : 0;
    const breath = this.quiet() ? 0 : Math.sin(this.app.t * 2.8) * 0.027;
    const beat = id === 'player' ? this.app.harvestBeat : undefined;
    const age = beat ? this.app.t - beat.at : Infinity;
    const gesture = !quiet && !riding && !this.grab && age < 0.48 ? Math.sin(age * 15) * 0.15 * Math.exp(-age * 4) : 0;
    if (beat && age < 0.45 && !distance && Math.abs(beat.point.x - x) > 7) a.left = beat.point.x < x;
    const press = quiet || riding ? 0 : Math.cos(a.stride * 2) * a.walkWeight * 0.042 + gesture;
    const spring = sleeping ? 0.22 + breath : (id === 'player' ? this.spring : 0) + press;
    const pull = !sleeping && id === 'player' ? this.pull : 0;
    const tilt =
      sway * 0.044 +
      gesture * (a.left ? -1 : 1) * 0.86 +
      rest * 0.018 +
      pull +
      angling * (a.left ? 1 : -1) +
      (id === 'player' ? this.wallLean : 0);
    const size = avatarSize(s);
    const w = size.w * (riding ? RIDER_SCALE : 1);
    const h = size.h * (riding ? RIDER_SCALE : 1);
    const sprite = this.art.sprite(key, color);
    // The rider sits down in the acorn cup; its wall hides their lower body and the crank turns with the wheels.
    a.cartBack.setVisible(riding);
    a.cartFront.setVisible(riding);
    if (riding) {
      const frame = quiet ? 0 : Math.floor(a.stride / (Math.PI / 4)) % CART_FRAMES;
      a.cartBack
        .setPosition(x, ground)
        .setDepth(ground - 0.05)
        .setFlipX(a.left);
      a.cartFront
        .setTexture(`cart-front-${frame}`)
        .setPosition(x, ground)
        .setDepth(ground + 0.008)
        .setFlipX(a.left);
      x += CART_SEAT.x * (a.left ? -1 : 1);
      y = ground + CART_SEAT.y;
    }
    y -= lift;
    const origin = actorFoot(s, a.left);
    const faceY = y + h * spring * 0.51;
    const blink = !quiet && !this.grab && !moving && !riding && (this.app.t + petSeed(id) * 0.053) % 5.37 < 0.105;
    a.shadow
      .setPosition(footX, ground - 2.2)
      .setDepth(ground - 0.1)
      .setDisplaySize(riding ? CART_SIZE * 0.95 : w * (0.82 + spring * 0.24), 15)
      .setVisible(true);
    a.image
      .setTexture(sprite.body, actorTexture(key, stepFrame))
      .setOrigin(origin, s.sole)
      .setPosition(x, y)
      .setDepth(ground)
      .setDisplaySize(w * (1 + spring * 0.62), h * (1 - spring))
      .setFlipX(a.left)
      .setRotation(tilt)
      .setVisible(true);
    a.face
      .setTexture(
        sleeping || blink || (age < 0.32 && age > 0.11 && !quiet && beat?.op === 'fruit') ? sprite.asleep : sprite.face,
      )
      .setOrigin(origin, s.sole)
      .setPosition(x, faceY)
      .setDepth(ground + 0.005)
      .setDisplaySize(w, h)
      .setFlipX(a.left)
      .setRotation(tilt)
      .setVisible(true);
    a.held.setVisible(false);
    const game = this.app;
    if (id === 'player' && !sleeping && !riding && !game.arriving && !game.state.fishing && game.tool !== 'rod') {
      const tool = game.tool;
      const active: HeldTool | undefined =
        game.farmSelection?.op === 'water'
          ? 'watering'
          : tool === 'hoe' || tool === 'axe' || tool === 'pickaxe'
            ? tool
            : undefined;
      if (active) {
        const gesture = game.toolGesture;
        const age = gesture?.tool === active ? game.t - gesture.at : Infinity;
        const dx = gesture ? gesture.point.x - x : 0;
        const dy = gesture ? gesture.point.y - y : 0;
        const length = Math.hypot(dx, dy);
        const heading = age < 0.58 && length > 1 ? { x: dx / length, y: dy / length } : game.heading;
        const pose = toolPose(active, heading, a.left, a.stride, sway, age, quiet);
        const pin = this.art.grip(key, stepFrame, a.left, pose.side);
        const px = (pin.x - origin) * a.image.displayWidth - pose.side * (pose.behind ? 4 : 1.75);
        const py = (pin.y - s.sole) * a.image.displayHeight;
        const sin = Math.sin(tilt);
        const cos = Math.cos(tilt);
        a.held
          .setTexture(`held-${active}`)
          .setDisplaySize(TOOL_SIZE * pose.scale, TOOL_SIZE)
          .setFlipX(pose.side < 0)
          // A flipped texture's off-centre grip must keep the same painted pin.
          .setOrigin(pose.side < 0 ? 1 - TOOL_GRIP.x : TOOL_GRIP.x, TOOL_GRIP.y)
          .setPosition(x + px * cos - py * sin, y + px * sin + py * cos)
          .setRotation(pose.rotation + tilt)
          .setDepth(ground + (pose.behind ? -0.017 : 0.007))
          .setVisible(true);
      }
    }
    const glasses = accessory === 'glasses';
    const hatTexture = glasses ? `glasses-${key}` : `stamp-${accessory}`;
    a.hat.setVisible(accessory !== 'none' && this.textures.exists(hatTexture));
    if (a.hat.visible) {
      a.hat.setTexture(hatTexture).setDepth(ground + 0.01);
      if (glasses) {
        a.hat.setOrigin(origin, s.sole).setFlipX(a.left).setPosition(x, faceY).setDisplaySize(w, h).setRotation(tilt);
      } else {
        const turned = a.left ? -1 : 1;
        a.hat
          .setOrigin(0.5)
          .setFlipX(false)
          .setPosition(x + h * (turned * 0.055 + sway * 0.02), y - h * 1.035 * (1 - spring))
          .setDisplaySize(83, 83)
          .setRotation(tilt + sway * 0.11);
      }
    }
    a.pet.clear().setVisible(pet);
    if (pet) {
      // It blends the Decko's body with today's weather or season, shifting slowly like a real chameleon.
      const target = chameleonColor(avatarColor(color, kind), this.sky);
      a.petColor = a.petColor ? stepColor(a.petColor, target, quiet ? 1 : dt || this.game.loop.delta / 1000) : target;
      const turned = a.left ? -1 : 1;
      const hatted = a.hat.visible && !glasses;
      const scale = (h / 54) * 1.05;
      const top = y - h * (hatted ? 1.32 : 0.98) * (1 - spring);
      paintPetGraphics(a.pet, x + h * (turned * 0.04 + sway * 0.02), top - 6 * scale, scale, {
        color: a.petColor,
        left: a.left,
        t: this.app.t,
        sleeping,
        still: quiet,
        seed: petSeed(id),
      });
      a.pet.setDepth(ground + 0.012);
    }
  }

  inspectSnow(): number {
    return this.snowTrail?.count ?? 0;
  }

  inspectSnowRuts(): number {
    return this.snowTrail?.rutCount ?? 0;
  }

  inspectPlayer() {
    const a = this.actors.get('player');
    if (!a) return null;
    return {
      view: a.left ? 'left' : 'right',
      left: a.left,
      y: a.image.y,
      shadowY: a.shadow.y,
      depth: a.image.depth,
      frame: a.image.frame.name,
      width: a.image.displayWidth,
      faceWidth: a.face.displayWidth,
      faceTexture: a.face.texture.key,
      cart: a.cartBack.visible,
      pet: a.pet.visible ? a.petColor : null,
      held: a.held.visible
        ? {
            tool: a.held.texture.key,
            x: a.held.x,
            y: a.held.y,
            rotation: a.held.rotation,
            behind: a.held.depth < a.image.depth,
          }
        : null,
      contact: this.wallContact,
      contactLean: this.wallLean,
      grabbed: this.grab !== null,
    };
  }

  inspectHouseDecko() {
    const actor = this.actors.get('working');
    if (!actor?.image.visible || !this.app.indoors) return null;
    const { x, y, h } = this.houseDecko;
    const canvas = this.game.canvas.getBoundingClientRect();
    return {
      x: canvas.left + (x - this.cam.x) * this.zoom,
      y: canvas.top + (y - h * 0.48 - this.cam.y) * this.zoom,
      held: this.houseDrag !== null,
      shadow: actor.shadow.visible,
      reaction: this.emote.visible ? this.emote.text : '',
    };
  }

  private hideActor(id: string): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.shadow.setVisible(false);
    a.image.setVisible(false);
    a.face.setVisible(false);
    a.hat.setVisible(false);
    a.held.setVisible(false);
    a.cartBack.setVisible(false);
    a.cartFront.setVisible(false);
    a.pet.clear().setVisible(false);
  }

  private walk(dt: number, x: number, y: number, analog = false): void {
    const game = this.app;
    const { x: fromX, y: fromY } = game.p;
    const speed = SPEED * (game.riding ? CART_SPEED : 1);
    const elevation = game.elevationMovement();
    if (elevation && (x || y))
      game.heading = Math.abs(x) >= Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) };
    let dx = x;
    let dy = y;
    const next = game.route[0];
    // Never turn a waypoint, released stick or residual velocity into a paid hop.
    const steering = !next && (x !== 0 || y !== 0);
    const guide = steering && elevation?.stairGuide(game.p, x, y);
    const jump = steering && !guide && game.canJump ? elevation?.jumpTarget(game.p, x, y) : undefined;
    if (jump !== this.attemptedJump) {
      // A rejected request (including hunger) must not retry every frame.
      this.attemptedJump = jump;
      if (jump !== undefined && elevation) {
        game.jump(jump, elevation);
        if (game.hopVisual || game.jumpPending) return;
      }
    }
    if (guide) ({ x: dx, y: dy } = guide);
    // Following a planned route: steer toward the next waypoint, stepping onto it when close.
    if (!x && !y && next) {
      dx = next.x - game.p.x;
      dy = next.y - game.p.y;
      if (
        Math.hypot(dx, dy) < speed * dt + 1.6 &&
        (elevation?.walkSegment(game.p, next) ?? visibleLine(game.p, next, (a, b) => game.isClear(a, b)))
      ) {
        game.p = { x: next.x, y: next.y };
        game.route.shift();
        // The server checks straight segments between received positions. Throttling
        // across a turn can cut straight through the corner we just walked around.
        if (elevation && game.route.length) game.publish(true);
        if (!game.route.length) {
          const done = game.target?.action ?? null;
          game.target = null;
          done?.();
        }
        dx = dy = 0;
        game.vx = game.vy = 0;
      }
    }
    const length = Math.hypot(dx, dy);
    if (length && next) {
      game.vx = (dx / length) * speed;
      game.vy = (dy / length) * speed;
    } else {
      const ease = Math.min(1, dt * (length ? 26 : 35));
      const throttle = analog ? Math.min(1, length) : 1;
      game.vx += ((length ? (dx / length) * speed * throttle : 0) - game.vx) * ease;
      game.vy += ((length ? (dy / length) * speed * throttle : 0) - game.vy) * ease;
    }
    if (!length && Math.hypot(game.vx, game.vy) < 9) game.vx = game.vy = 0;
    const brush = game.layout.walking.brushesShrub(game.p.x, game.p.y) ? 0.86 : 1;
    const along = game.vx * dt * brush;
    const down = game.vy * dt * brush;
    const beforeMove = game.p;
    const { hit, ...position } = moveAgainstObstacles(
      beforeMove,
      along,
      down,
      (a, b) => game.isClear(a, b),
      next || guide ? elevation?.walkSegment : elevation?.manualStep,
      game.owner && elevation && !next ? game.moveTrail : undefined,
    );
    game.p.x = position.x;
    game.p.y = position.y;
    this.lastMoveHit = hit;
    if (hit && dt > 0 && !next) {
      const braking = 1 - Math.exp(-dt * 29);
      game.vx += ((position.x - fromX) / (dt * brush) - game.vx) * braking;
      game.vy += ((position.y - fromY) / (dt * brush) - game.vy) * braking;
    }
    // Another player may have placed a solid object after the route was planned.
    this.idleStall =
      dt > 0 && next && next === game.route[0] && Math.hypot(fromX - game.p.x, fromY - game.p.y) < 0.01
        ? this.idleStall + dt
        : 0;
    if (this.idleStall >= 0.75) {
      if (game.idle === 'going-home') game.resetIdle();
      else {
        game.stopRoute();
        game.notice('길이 막혔어요. 다른 곳을 골라 주세요.');
      }
    }
  }

  /** Phaser pauses rendering in hidden tabs. Step only queued walking and idle state while timers can run. */
  private bindHiddenWalk(): () => void {
    const game = this.app;
    let timer = 0;
    const toggle = () => {
      window.clearInterval(timer);
      if (!document.hidden) {
        this.snapView = true;
        return;
      }
      game.butterflies.pause();
      let last = performance.now();
      timer = window.setInterval(() => {
        const now = performance.now();
        game.updateIdle(now, false);
        // Keep the collision step small and don't fast-forward travel after a browser freeze.
        for (
          let left = Math.min(1, (now - last) / 1000);
          left > 0 && game.route.length && !game.indoors && !game.modal && !game.friendChat && !game.arriving;
        ) {
          const step = Math.min(left, 0.04);
          this.walk(step, 0, 0);
          left -= step;
        }
        last = now;
        game.publish();
        game.sync();
      }, 250);
    };
    document.addEventListener('visibilitychange', toggle);
    toggle();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', toggle);
    };
  }

  override update(ms: number): void {
    if (document.hidden) return;
    const game = this.app;
    const winter = game.season === 'winter';
    this.snowTrail.active(winter && !game.arriving, game.peers);
    if (this.landscape.terrain !== game.layout.terrain) {
      this.landscape.destroy();
      this.landscape = new Landscape(this, game.layout.terrain, game.season);
      this.snowTrail.reset();
      this.footpath.reset();
      this.snapView = true;
      this.hover = null;
    }
    this.landscape.setSeason(game.season);
    const input = this.client.input;
    if (game.modal || game.arriving) {
      input.keys.clear();
      game.stopRoute();
    }
    if (this.starting) {
      this.last = ms;
      this.starting = false;
    }
    const dt = Math.min(0.04, Math.max(0, (ms - this.last) / 1000));
    this.last = ms;
    game.t += dt;
    if (game.hopVisual && game.t - game.hopVisual.at >= HOP_SECONDS) game.hopVisual = undefined;
    const before = { ...game.p };
    const castBeforeWalking = game.state.fishing;
    input.poll();
    game.watchFishing();
    if (game.fishingReel && (game.tool !== 'rod' || game.t - game.fishingReel.at > 1.35)) game.fishingReel = undefined;
    game.updateIdle(performance.now(), input.held || this.grab !== null);

    for (const f of game.fx) f.life += dt;
    game.fx = game.fx.filter((f) => f.life < f.duration);

    this.lastMoveHit = false;
    if (game.hut || this.hutShown) this.updateHut(dt);
    if (game.climb || this.climbShown) this.updateClimb(dt);
    if (
      !game.hut &&
      !game.climb &&
      !game.indoors &&
      !game.arriving &&
      !game.modal &&
      !game.friendChat &&
      !this.grab &&
      !game.jumpPending &&
      !game.hopVisual &&
      game.idle !== 'sleeping'
    ) {
      const right = +(input.keys.has('d') || input.keys.has('arrowright'));
      const left = +(input.keys.has('a') || input.keys.has('arrowleft'));
      const down = +(input.keys.has('s') || input.keys.has('arrowdown'));
      const up = +(input.keys.has('w') || input.keys.has('arrowup'));
      const axis = input.movePad ?? input.gamePad;
      this.walk(dt, axis?.x ?? right - left, axis?.y ?? down - up, !!axis);
    } else game.vx = game.vy = 0;

    // The server already owns the landing. Follow the feet over the gap
    // rather than panning a whole cell on the take-off frame.
    const hop = game.hopVisual;
    const progress = hop && !this.quiet() ? (game.t - hop.at) / HOP_SECONDS : 1;
    const feet = hop
      ? {
          x: hop.from.x + (hop.to.x - hop.from.x) * progress,
          y: hop.from.y + (hop.to.y - hop.from.y) * progress,
        }
      : game.p;
    this.travel = game.indoors || hop ? { x: 0, y: 0 } : { x: game.p.x - before.x, y: game.p.y - before.y };
    game.walked = Math.hypot(this.travel.x, this.travel.y) > 0.4;
    if (game.walked) {
      this.snowTrail.walk('me', before, game.p, ms / 1000, (x, y) => snowyFooting(game, x, y), game.riding);
      if (castBeforeWalking && game.state.fishing === castBeforeWalking) game.cancelFishing();
      const angle = Math.round(Math.atan2(this.travel.y, this.travel.x) / (Math.PI / 4)) * (Math.PI / 4);
      game.heading = { x: Math.cos(angle), y: Math.sin(angle) };
    }
    game.stepButterflies(dt, input.held || !!this.grab);

    const quiet = game.arriving || this.quiet();
    if (!quiet && this.lastMoveHit && this.wallGap > 0.095 && this.bumpAge > 0.2) {
      this.bumpAge = 0;
      this.bumpDirection = Math.abs(game.heading.x) > 0.3 ? game.heading.x : 0;
    } else this.bumpAge += dt;
    this.wallGap = this.lastMoveHit ? 0 : this.wallGap + dt;
    this.wallContact = this.lastMoveHit;
    // A brief body settle only; no hit shake, no shove, and the feet stay put.
    const bump = Math.min(1, this.bumpAge / 0.17);
    this.wallLean = quiet ? 0 : this.bumpDirection * Math.sin(Math.PI * bump) * (1 - bump) * 0.067;
    const room = villageMap.rooms[game.slot] ?? villageMap.rooms[0]!;
    const titleView = game.arriving ? game.places.plaza : undefined;
    this.cameraMotion.step(
      titleView ?? feet,
      hop
        ? { x: ((hop.to.x - hop.from.x) * dt) / HOP_SECONDS, y: ((hop.to.y - hop.from.y) * dt) / HOP_SECONDS }
        : this.travel,
      dt,
      !titleView && game.indoors,
      !!titleView || quiet || this.snapView,
      !titleView && !game.indoors && !quiet && !game.modal ? (game.state.fishing ?? game.fishingReel?.line) : null,
    );
    this.snapView = false;
    this.frameCamera(room);
    this.updateSquirrel();
    game.publish();

    const sky = this.client.atmosphere.tick(ms, {
      time: game.owner ? 'auto' : game.state.time,
      weather: game.owner ? 'auto' : game.state.weather,
      season: game.owner ? 'auto' : game.state.season,
      worldNow: game.worldNow(),
      reducedMotion: quiet,
      view: { ...this.cam, zoom: this.zoom },
      room: { ...room.rect, strength: Math.max(0, Math.min(1, (this.focusMix - 0.19) * 2.5)) },
    });
    this.sky = sky;
    this.footpath.tick(game, this.travel, sky, quiet);
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const press = this.grab ? clamp(0.15 + this.grab.dy / 160, -0.1, 0.28) : 0;
    const bend = this.grab ? clamp(this.grab.dx / 200, -0.19, 0.19) : 0;
    if (quiet) {
      this.spring = this.grab ? 0.12 : 0;
      this.springSpeed = this.pull = 0;
    } else {
      this.springSpeed += ((press - this.spring) * 225 - this.springSpeed * 14) * dt;
      this.spring = clamp(this.spring + this.springSpeed * dt, -0.19, 0.32);
      this.pull += (bend - this.pull) * Math.min(1, dt * 14);
    }
    this.landscape.tide(game.t, { ...this.cam, w: this.vw / this.zoom, h: this.vh / this.zoom }, quiet);
    this.landscape.rustle(
      [
        game.p,
        ...[...game.peers.values()]
          .filter((p) => !p.busy && p.x != null && p.y != null)
          .map((p) => ({ x: p.x!, y: p.y! })),
      ],
      dt,
      quiet,
      game.t,
    );

    if (ms - this.hudAt > 95) {
      this.hudAt = ms;
      game.sync();
      this.client.refreshHud(ms, sky);
    }
    this.paint(dt, ms / 1000, feet, hop ? Math.sin(progress * Math.PI) * 18 : 0);
    this.snowTrail.paint(ms / 1000);
    if (this.boot && this.hudAt > 0) {
      this.boot.hidden = true;
      this.boot = null;
    }
  }

  private paintOutdoor(): void {
    const game = this.app;
    const g = this.outdoorHighlight;
    const target = !game.indoors && !game.modal && !game.arriving ? game.outdoorTarget() : undefined;
    if (!target) {
      if (this.outdoorKey) g.clear().setVisible(false);
      this.outdoorKey = '';
      return;
    }
    const stock = target.item && game.state.pocket.outdoor?.[target.item.id];
    const peerTick = game.netStatus === 'solo' ? 0 : Math.floor(game.t * 8);
    const key = `${target.index}:${target.op}:${target.item?.id}:${target.item?.rotation}:${Math.round(game.p.x)}:${Math.round(game.p.y)}:${game.worldState?.rev}:${stock}:${peerTick}`;
    if (key === this.outdoorKey) return;
    this.outdoorKey = key;
    g.clear().setVisible(true);
    const error = game.outdoorFeedback(target);
    const color = error ? 0xd5896e : 0xf4efb0;
    for (const id of target.cells) {
      const { x, y } = cellCenter(id);
      g.fillStyle(color, 0.28).lineStyle(2, color, 0.94);
      g.fillRoundedRect(x - CELL_W / 2 + 2, y - CELL_H / 2 + 2, CELL_W - 4, CELL_H - 4, 7);
      g.strokeRoundedRect(x - CELL_W / 2 + 2, y - CELL_H / 2 + 2, CELL_W - 4, CELL_H - 4, 7);
    }
    if (!target.item || !game.outdoorMode?.id) return;
    const { x, y } = cellCenter(target.index);
    const angle = ((target.item.rotation - 1) * Math.PI) / 2;
    g.fillStyle(color, 0.94).fillTriangle(
      x + 11 * Math.cos(angle),
      y + 11 * Math.sin(angle),
      x + 7 * Math.cos(angle + 2.3),
      y + 7 * Math.sin(angle + 2.3),
      x + 7 * Math.cos(angle - 2.3),
      y + 7 * Math.sin(angle - 2.3),
    );
  }

  private paint(dt: number, at: number, feet: Point, lift: number): void {
    const game = this.app;
    const roomAlpha = Math.max(0, Math.min(1, (this.focusMix - 0.12) * 5));
    for (const [i, layers] of this.roomLayers.entries()) {
      const visible = roomAlpha > 0 && i === game.slot;
      for (const layer of layers) layer.setVisible(visible).setAlpha(roomAlpha);
    }

    const nightRoom = !!this.nightWash && this.focusMix > 0.12 && document.documentElement.classList.contains('dark');
    this.nightWash?.setVisible(nightRoom).setAlpha(roomAlpha);

    const hover = this.hover && !game.walked && game.t - this.hover.at < 2 ? this.hover.screen : null;
    this.garden.paint(
      game,
      dt,
      this.quiet() || game.arriving,
      hover
        ? {
            x: this.cam.x + hover.x / (this.zoom * this.density),
            y: this.cam.y + hover.y / (this.zoom * this.density),
          }
        : null,
    );
    this.paintOutdoor();
    for (const [i, decor] of this.decorations.entries()) {
      const mine = i === game.slot;
      const friendHome = game.npcHomeSlots().includes(i);
      const occupied = game.homeSlots.includes(i) || friendHome;
      const home =
        !occupied || friendHome
          ? undefined
          : mine
            ? (game.draft ?? game.state)
            : game.worldState?.homes.find((h) => h.slot === i);
      this.landscape.setHouse(i, occupied, home?.roof, mine ? 1 - roomAlpha : 1, game.homeStyleAt(i));
      const planter = home?.decor === 'planter' || (home && 'potted' in home && home.potted);
      const redraw = planter && game.gearMode;
      decor.setVisible(!!(planter || home?.decor === 'lamp'));
      decor.setTexture(redraw ? 'a-grid-planter' : planter ? 'stamp-planter' : 'stamp-lamp');
      decor.setOrigin(0.5, redraw ? STAMP_FOOT : 0.75).setDisplaySize(redraw ? 110 : 64, redraw ? 110 : 64);
    }

    const postboxTexture = game.gearMode ? 'a-grid-mailbox' : 'grid-mailbox';
    for (const [slot, box] of this.postboxes.entries()) {
      if (box.texture.key !== postboxTexture) box.setTexture(postboxTexture);
      box
        .setVisible(game.homeSlots.includes(slot) || game.npcHomeSlots().includes(slot))
        .setAlpha(slot === game.slot ? 1 - roomAlpha : 1);
    }
    const ownBox = this.postboxes[game.slot];
    this.newLetter.setVisible(!!ownBox?.visible && !game.indoors && !game.arriving && game.unreadLetters > 0);
    if (ownBox) this.newLetter.setPosition(ownBox.x, ownBox.y - 55);

    const kind = game.draft?.kind ?? game.state.kind;
    const color = game.draft?.color ?? game.state.color;
    if (game.arriving) {
      this.hideActor('player');
      this.hideActor('working');
    } else if (game.indoors) {
      this.hideActor('player');
      const room = villageMap.rooms[game.slot] ?? villageMap.rooms[0]!;
      const s = SPRITES[frameFor(kind)]!;
      const a = this.actor('working');
      a.held.setVisible(false);
      const w = avatarSize(s).w * 0.76;
      const h = (w * s.h) / s.w;
      const sprite = this.art.sprite(frameFor(kind), color);
      a.shadow.setVisible(false);
      a.hat.setVisible(false);
      a.held.setVisible(false);
      a.cartBack.setVisible(false);
      a.cartFront.setVisible(false);
      const rx = room.cx + 22;
      const ry = room.cy + 47;
      this.houseDecko = { x: rx, y: ry, w, h };
      const t = game.t;
      const held = !!this.houseDrag;
      if (this.mood && t > this.mood.until) this.mood = null;
      const kind2 = held ? (this.mood?.kind === 'dizzy' ? 'dizzy' : 'surprised') : (this.mood?.kind ?? 'idle');
      // Breathing, an occasional blink, and a little bounce when pleased.
      const quiet = this.quiet();
      const breathe = quiet ? 0 : Math.sin(t * 2.1);
      // Smaller than standing so the chair back remains visible.
      const sitScale = held ? 1 : 0.8;
      let sx = sitScale * (1 - 0.012 * breathe);
      let sy = sitScale * (1 + 0.02 * breathe);
      const blink = !quiet && t % 4.3 < 0.14;
      let closed = blink;
      let lift = 0;
      let tilt = 0;
      let mark = '';
      if (kind2 === 'surprised') {
        sx = 0.93;
        sy = 1.1;
        mark = '!';
      } else if (kind2 === 'dizzy') {
        tilt = quiet ? 0 : Math.sin(t * 16) * 0.2;
        closed = true;
        mark = '@';
      } else if (kind2 === 'happy') {
        const age = t - (this.mood?.from ?? t);
        closed = true;
        lift = quiet ? 0 : Math.abs(Math.sin(age * 9)) * 9 * Math.max(0, 1 - age / 1.4);
        mark = '♥';
      }
      // Held by the pointer: it follows the drag, lifted a little.
      const px = rx + (this.houseDrag?.dx ?? 0);
      const py = ry + (this.houseDrag?.dy ?? 0) - (held ? 8 : 0) - lift;
      const alpha = Math.min(1, Math.max(0, (this.focusMix - 0.19) * 5));
      a.shadow
        .setTexture('contact-shadow')
        .setPosition(rx + (this.houseDrag?.dx ?? 0), ry + (this.houseDrag?.dy ?? 0) + 2)
        .setDepth(FOCUS_DEPTH + (held ? 3.4 : 2.4))
        .setDisplaySize(w * (held || lift > 2 ? 0.7 : 0.95), 12)
        .setAlpha(alpha * 0.4)
        .setVisible(alpha > 0 && held);
      a.image
        .setTexture(sprite.body, actorTexture(frameFor(kind)))
        .setOrigin(actorFoot(s), s.sole)
        .setDepth(FOCUS_DEPTH + (held ? 3.5 : 2.5))
        .setPosition(px, py)
        .setDisplaySize(w * sx, h * sy)
        .setFlipX(false)
        .setRotation(tilt)
        .setVisible(alpha > 0)
        .setAlpha(alpha);
      a.face
        .setTexture(closed ? sprite.asleep : sprite.face)
        .setOrigin(actorFoot(s), s.sole)
        .setDepth(FOCUS_DEPTH + (held ? 3.6 : 2.6))
        .setPosition(px, py)
        .setDisplaySize(w * sx, h * sy)
        .setFlipX(false)
        .setRotation(tilt)
        .setVisible(alpha > 0)
        .setAlpha(alpha);
      this.emote
        .setText(mark)
        .setPosition(px + w * 0.28, py - h * sy - 2)
        .setVisible(!!mark && alpha > 0)
        .setAlpha(alpha);
    } else {
      this.hideActor('working');
      this.emote.setVisible(false);
      const rest = this.quiet() ? 0 : Math.max(0, 1 - (game.t - game.restAt) * 5);
      const angling =
        game.tool === 'rod' && (game.state.fishing || game.fishingReel)
          ? anglingPose(
              game.p,
              game.heading,
              game.state.fishing,
              game.fishingReel,
              game.worldNow(),
              game.t,
              this.quiet(),
            )
          : undefined;
      this.showActor(
        'player',
        feet.x,
        feet.y,
        kind,
        color,
        this.travel,
        game.draft?.accessory ?? game.state.accessory,
        rest,
        game.idle === 'sleeping',
        angling?.lean,
        angling ? angling.direction.x * 25 : undefined,
        dt,
        game.riding,
        game.petShown,
        lift,
      );
    }

    // The friends who live in this village: out for a stroll, or indoors with the door closed.
    const steps = game.arriving ? [] : game.stepNpcs(dt);
    for (const [i, npc] of game.npcs.entries()) {
      const id = `friend:${npc.spec.id}`;
      if (!npc.visible || game.arriving) {
        this.hideActor(id);
        continue;
      }
      this.showActor(id, npc.x, npc.y, npc.spec.kind, npc.spec.color, steps[i] ?? { x: 0, y: 0 });
    }

    for (const id of this.actors.keys()) if (id.startsWith('peer:') && !game.peers.has(id.slice(5))) this.hideActor(id);
    for (const m of game.peers.values()) {
      if (m.busy || m.climb || !Number.isFinite(m.x) || !Number.isFinite(m.y)) {
        this.hideActor(`peer:${m.id}`);
        continue;
      }
      const mx = m.x!;
      const my = m.y!;
      const a = m.drawX ?? mx;
      const b = m.drawY ?? my;
      const ease = 1 - Math.exp(-dt * 17);
      m.drawX = a + (mx - a) * ease;
      m.drawY = b + (my - b) * ease;
      this.snowTrail.walk(
        m.id,
        { x: a, y: b },
        { x: m.drawX, y: m.drawY },
        at,
        (x, y) => snowyFooting(game, x, y),
        !!m.riding && !m.sleeping,
      );
      this.showActor(
        `peer:${m.id}`,
        m.drawX,
        m.drawY,
        m.kind,
        m.color,
        { x: m.drawX - a, y: m.drawY - b },
        m.accessory,
        0,
        m.sleeping,
        0,
        undefined,
        0,
        !!m.riding && !m.sleeping,
        !!m.pet,
      );
    }
    this.client.painter.paint(game, this.view, this.sky);
  }
}
