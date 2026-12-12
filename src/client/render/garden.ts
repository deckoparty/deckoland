import type Phaser from 'phaser';
import { GROW_MS } from '../../shared/content';
import {
  adjoining,
  CELL_H,
  CELL_W,
  cellAt,
  cellCenter,
  FRUIT_GROW_MS,
  type Garden,
  type GroundState,
  TREE_GROW_MS,
  treeMature,
  treeObject,
} from '../../shared/gardening';
import { type OutdoorPlacement, outdoorSpec } from '../../shared/outdoor-catalog';
import type { Season } from '../../shared/seasons';
import type { Point } from '../../shared/village';
import type { Game } from '../app';
import { paintDirtTile } from './a-grid-art';
import { paintAWeed } from './a-surfaces';
import { swayTree } from './a-trees';
import { FarmPainter } from './farm-art';
import { outdoorFrame } from './outdoor-frame';
import { paintOutdoorFurnishing } from './outdoor-furnishing-art';
import { paintBoulder } from './resource-art';
import { resolveSky } from './weather';
import { buildATreeArt, buildGridArt, STAMP_FOOT } from './world-art';

/** The paths and beds are ground; foliage itself is sorted along the same foot-Y axis as Decko. */
export class GardenPainter {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly cursor: Phaser.GameObjects.Graphics;
  private trees: Phaser.GameObjects.Image[] = [];
  private season?: Season;
  private plants: Phaser.GameObjects.Image[] = [];
  private outdoor: Phaser.GameObjects.Image[] = [];
  private outdoorGround: GroundState['outdoor'];
  private outdoorLit = false;
  private preview?: Phaser.GameObjects.Image;
  private previewKey = '';
  private previous: GroundState | null = null;
  private garden: Garden | null = null;
  private nextAt = Infinity;
  private readonly farm: FarmPainter;

  constructor(private readonly scene: Phaser.Scene) {
    this.ground = scene.add.graphics().setDepth(-9990);
    this.cursor = scene.add.graphics().setDepth(-9989);
    this.farm = new FarmPainter(scene);
    buildGridArt(scene.textures);
  }

  paint(game: Game, dt: number, quiet: boolean, hover: Point | null): void {
    this.farm.paint(game, hover);
    const { ground } = game.state;
    const now = game.worldNow();
    this.preview?.setVisible(false);
    const garden = game.layout.garden;
    const season = game.season;
    if (garden !== this.garden || ground !== this.previous || now >= this.nextAt || season !== this.season)
      this.refreshGround(garden, ground, now, !!game.layout.terrain.grid, season);
    for (const tree of this.trees) {
      const hit = game.harvestBeat;
      const age = hit && tree.x === hit.point.x && tree.y === hit.point.y ? game.t - hit.at : Infinity;
      const kick = age < 0.72 ? Math.sin(age * 28) * 0.14 * Math.exp(-age * 5) : 0;
      swayTree(tree, game.p, game.t, dt, quiet, kick);
    }
    this.paintOutdoor(game, ground.outdoor, now);
    const { editableCell, hitObject, landAction, objectAt } = garden;
    this.cursor.clear();
    if (
      !game.indoors &&
      game.idle !== 'sleeping' &&
      !game.modal &&
      !game.arriving &&
      game.tool !== 'hand' &&
      game.tool !== 'rod'
    ) {
      const hit = hover && game.tool !== 'path' ? hitObject(ground, hover, now) : -1;
      const index = hit >= 0 ? hit : hover ? cellAt(hover) : game.aimCell();
      if (!editableCell(index) && !objectAt(ground, index)) return;
      const { x, y } = cellCenter(index);
      const action = landAction(ground, game.tool, index, now);
      const valid = action !== null;
      if (action && (action.op.startsWith('place-') || action.op === 'plant-tree')) {
        const key = `${game.layout.terrain.grid ? 'a-' : ''}grid-${action.op === 'plant-tree' ? 'sapling' : game.tool}`;
        this.showPreview(key, () =>
          this.scene.add.image(0, 0, key).setOrigin(0.5, STAMP_FOOT).setDisplaySize(128, 128),
        );
        this.preview?.setPosition(x, y).setDepth(y + 0.2);
      }
      if (game.tool === 'axe' || game.tool === 'pickaxe') {
        if (valid) {
          this.cursor.fillStyle(0xffefd0, 0.12).fillEllipse(x, y + 3, 49, 24);
          this.cursor.lineStyle(1.5, 0xfff5d6, 0.88).strokeEllipse(x, y + 3, 49, 24);
        }
        return;
      }
      this.cursor.lineStyle(1, 0xfff5d6, 0.23);
      for (const a of [-1, 0, 1])
        for (const b of [-1, 0, 1]) {
          if (!a && !b) continue;
          const px = x + a * CELL_W;
          const py = y + b * CELL_H;
          if (editableCell(cellAt({ x: px, y: py }))) this.cursor.strokeRoundedRect(px - 21, py - 17, 42, 34, 5);
        }
      this.cursor.fillStyle(0xffefd0, valid ? 0.13 : 0.04).fillRoundedRect(x - 21, y - 17, 42, 34, 8);
      this.cursor.lineStyle(1.7, 0xfff5d6, valid ? 0.94 : 0.36).strokeRoundedRect(x - 21, y - 17, 42, 34, 8);
    }
  }

  private showPreview(key: string, create: () => Phaser.GameObjects.Image | undefined) {
    if (this.previewKey !== key) {
      this.preview?.destroy();
      this.preview = create();
      this.previewKey = key;
    }
    this.preview?.setVisible(true).setAlpha(0.55);
  }

  private outdoorImage(item: OutdoorPlacement, lit: boolean) {
    const spec = outdoorSpec(item.id);
    const frame = outdoorFrame(item);
    if (!spec || !frame) return;
    const { x, bottom, width: w, height: h } = frame;
    const activeLight = lit && spec.use === 'light';
    const key = `outdoor-stamp-${item.id}-${item.rotation}-${activeLight ? 'lit' : 'base'}`;
    // Keep canvas sprites at 2× with enough headroom for tall furniture and soft shadows.
    const sw = w + 48;
    const sh = h + 92;
    const foot = sh - 16;
    if (!this.scene.textures.exists(key)) {
      const tile = this.scene.textures.createCanvas(key, sw * 2, sh * 2);
      if (!tile) return;
      const ctx = tile.getContext();
      ctx.scale(2, 2);
      paintOutdoorFurnishing(ctx, item.id, sw / 2, foot, {
        width: w,
        height: h,
        rotation: item.rotation,
        lit: activeLight,
      });
      tile.refresh();
    }
    return this.scene.add
      .image(x, bottom, key)
      .setOrigin(0.5, foot / sh)
      .setDisplaySize(sw, sh)
      .setDepth(spec.use === 'stairs' || spec.use === 'shore' ? -9987 : bottom + 0.18);
  }

  private paintOutdoor(game: Game, placements: GroundState['outdoor'], now: number): void {
    const preview =
      game.outdoorMode?.id && !game.indoors && !game.modal && !game.arriving ? game.outdoorTarget()?.item : null;
    if (!placements && !this.outdoorGround && !preview) return;
    const time = resolveSky(now, game.state).time;
    const lit = time === 'dawn' || time === 'evening' || time === 'night' || time === 'midnight';
    if (preview) {
      this.showPreview(`outdoor:${preview.id}:${preview.rotation}:${preview.anchor}:${lit}`, () =>
        this.outdoorImage(preview, lit),
      );
    }
    if (placements !== this.outdoorGround || lit !== this.outdoorLit) {
      for (const image of this.outdoor) image.destroy();
      this.outdoor = [];
      this.outdoorGround = placements;
      this.outdoorLit = lit;
      for (const item of Object.values(placements ?? {})) {
        const image = this.outdoorImage(item, lit);
        if (image) this.outdoor.push(image);
      }
    }
    for (const image of this.outdoor) image.setVisible(!game.indoors);
  }

  private refreshGround(garden: Garden, state: GroundState, now: number, newTiles: boolean, season: Season): void {
    this.season = season;
    this.trees = [];
    const { editableCell, fruitReady, gridObjects, groundKind, objectAt, rockAt, rockCells, resourceReadyAt, WEEDS } =
      garden;
    this.garden = garden;
    this.previous = state;
    this.nextAt = Infinity;
    this.ground.clear();
    if (newTiles) {
      buildATreeArt(this.scene.textures, season);
      if (!this.scene.textures.exists('a-stamp-weed')) {
        const texture = this.scene.textures.createCanvas('a-stamp-weed', 128, 128)!;
        paintAWeed(texture.getContext());
        texture.refresh();
      }
    }
    for (const p of this.plants) p.destroy();
    this.plants = [];
    const ids = new Set([...WEEDS, ...Object.keys(state.cells).map(Number)]);
    // First the dark ground contours, then the inset tops so seams never stack a dark border.
    for (const tone of [0, 1]) {
      for (const id of ids) {
        if (!editableCell(id)) continue;
        const kind = groundKind(state, id, now);
        const { x, y } = cellCenter(id);
        if (kind === 'path') {
          if (!newTiles) this.drawPath(garden, state, id, x, y, now, tone === 1);
          else if (!tone) this.drawATile(garden, state, id, x, y, now);
        } else if (!tone && (kind === 'soil' || kind === 'seed' || kind === 'ready')) this.drawBed(x, y, id);
        if (tone && !objectAt(state, id) && (kind === 'seed' || kind === 'ready' || kind === 'weed')) {
          const sprite = kind === 'ready' ? 'ripe' : kind;
          const s = this.scene.add
            .image(x, y + 4, `${newTiles && kind === 'weed' ? 'a-' : ''}stamp-${sprite}`)
            .setOrigin(0.5, 0.75)
            .setDisplaySize(kind === 'weed' ? 62 : 47, kind === 'weed' ? 62 : 47)
            .setDepth(y + 4);
          this.plants.push(s);
          if (kind === 'seed') this.nextAt = Math.min(this.nextAt, state.cells[id]! + GROW_MS);
        }
      }
    }
    for (const i of rockCells) {
      if (!rockAt(state, i)) continue;
      const { x, y } = cellCenter(i);
      const ready = resourceReadyAt(state, i, 'stone');
      const spent = ready > now;
      if (spent) this.nextAt = Math.min(this.nextAt, ready);
      const variant = i % 3;
      const key = `boulder-${variant}${spent ? '-spent' : ''}`;
      if (!this.scene.textures.exists(key)) {
        const texture = this.scene.textures.createCanvas(key, 96, 72)!;
        paintBoulder(texture.getContext(), variant, spent);
        texture.refresh();
      }
      const rock = this.scene.add
        .image(x, y, key)
        .setOrigin(0.5, 61 / 72)
        .setDisplaySize(54, 40.5)
        .setDepth(y);
      this.plants.push(rock);
    }
    for (const [i, obj] of gridObjects(state)) {
      const { x, y } = cellCenter(i);
      const mature = treeMature(obj, now);
      const ready = fruitReady(state, i, now);
      const key = treeObject(obj) ? (!mature ? 'sapling' : ready ? obj.kind : `${obj.kind}-bare`) : obj.kind;
      const tall = treeObject(obj) && mature;
      const artKey = `${newTiles ? 'a-' : ''}grid-${key}${newTiles && tall ? `-${season}` : ''}`;
      const sprite = this.scene.add
        .image(x, y, artKey)
        .setOrigin(0.5, STAMP_FOOT)
        .setDisplaySize(
          newTiles && treeObject(obj) && mature ? 139 : 128,
          newTiles && treeObject(obj) && mature ? 151 : 128,
        )
        .setDepth(obj.kind === 'mat' ? -9988 : y + 0.2);
      this.plants.push(sprite);
      if (tall) this.trees.push(sprite);
      if (treeObject(obj) && !mature) this.nextAt = Math.min(this.nextAt, obj.made + TREE_GROW_MS);
      else if (treeObject(obj) && !ready) this.nextAt = Math.min(this.nextAt, obj.picked + FRUIT_GROW_MS);
    }
  }

  private drawATile(garden: Garden, state: GroundState, id: number, x: number, y: number, now: number): void {
    const mask = adjoining(id).reduce(
      (bits, neighbor, direction) =>
        neighbor >= 0 && garden.groundKind(state, neighbor, now) === 'path' ? bits | (1 << direction) : bits,
      0,
    );
    const key = `a-dirt-${mask}`;
    if (!this.scene.textures.exists(key)) {
      const tile = this.scene.textures.createCanvas(key, CELL_W * 2, CELL_H * 2)!;
      paintDirtTile(tile.getContext(), mask);
      tile.refresh();
    }
    this.plants.push(this.scene.add.image(x, y, key).setDisplaySize(CELL_W, CELL_H).setDepth(-9990));
  }

  private drawPath(
    garden: Garden,
    state: GroundState,
    index: number,
    x: number,
    y: number,
    now: number,
    inset: boolean,
  ): void {
    const g = this.ground;
    const [n, e, s, w] = adjoining(index).map((id) => id >= 0 && garden.groundKind(state, id, now) === 'path');
    const dx = inset ? 18 : 20;
    const dy = inset ? 13 : 15;
    g.fillStyle(inset ? 0xe7c887 : 0xba9b60, inset ? 0.98 : 0.83);
    g.fillRoundedRect(x - dx, y - dy, dx * 2, dy * 2, inset ? 8 : 10);
    if (n) g.fillRect(x - dx, y - CELL_H / 2, dx * 2, CELL_H / 2);
    if (e) g.fillRect(x, y - dy, CELL_W / 2, dy * 2);
    if (s) g.fillRect(x - dx, y, dx * 2, CELL_H / 2);
    if (w) g.fillRect(x - CELL_W / 2, y - dy, CELL_W / 2, dy * 2);
    if (inset) {
      g.fillStyle(0x997144, 0.24).fillEllipse(x - 8 + (index % 13), y + 5, 3.4, 2.3);
      g.fillStyle(0xffe1a6, 0.72).fillEllipse(x + 9 - (index % 14), y - 4, 4, 2.7);
    }
  }

  private drawBed(x: number, y: number, id: number): void {
    const g = this.ground;
    g.fillStyle(0x7f5435, 0.55).fillRoundedRect(x - 20, y - 13, 40, 30, 9);
    g.fillStyle(0xb17a48).fillRoundedRect(x - 19, y - 15, 38, 29, 8);
    for (const yy of [-8, 0, 8]) {
      g.fillStyle(0x915a38).fillRoundedRect(x - 15, y + yy, 30, 4, 2);
      g.fillStyle(0xc79054).fillRoundedRect(x - 13, y + yy - 2, 26, 3, 1.5);
    }
    g.fillStyle(0xe1b477).fillEllipse(x - 5 + (id % 11), y + 11, 2.5, 2);
  }
}
