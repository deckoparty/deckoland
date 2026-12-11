import type Phaser from 'phaser';
import { farmWeather } from '../../shared/farm-weather';
import { CROPS, farmStatus } from '../../shared/farming';
import { CELL_H, CELL_W, cellAt, cellCenter } from '../../shared/grid';
import { islandDay } from '../../shared/seasons';
import type { Point } from '../../shared/village';
import type { Game } from '../app';

export class FarmPainter {
  private last: Game['state']['ground']['farm'];
  private day = Number.NaN;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly cursor: Phaser.GameObjects.Graphics;
  private readonly status: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.ground = scene.add.graphics().setDepth(-9986);
    this.cursor = scene.add.graphics().setDepth(-9985);
    this.status = scene.add
      .text(0, 0, '', {
        fontFamily: 'inherit',
        fontSize: '13px',
        color: '#fff5df',
        backgroundColor: '#3e523ce6',
        padding: { x: 7, y: 4 },
      })
      .setDepth(5900)
      .setOrigin(0.5, 1)
      .setVisible(false);
  }

  paint(game: Game, pointer: Point | null): void {
    const farm = game.state.ground.farm;
    const now = game.worldNow();
    const day = islandDay(now);
    const g = this.ground;
    if (this.last !== farm || this.day !== day) {
      this.last = farm;
      this.day = day;
      g.clear();
      for (const [key, crop] of Object.entries(farm?.crops ?? {})) {
        const index = Number(key);
        const { x, y } = cellCenter(index);
        const state = farmStatus(farm!, index, now, farmWeather)!;
        const step = state.growth;
        g.fillStyle(state.watered ? 0x8a654b : 0xab805b, 0.91).fillRoundedRect(x - 18, y - 12, 36, 25, 7);
        g.fillStyle(0x593f2c, 0.18).fillEllipse(x, y + 5, 22, 8);
        if (step === 0) {
          g.fillStyle(0x6a553c)
            .fillEllipse(x, y + 2, 6, 4)
            .fillEllipse(x - 7, y - 2, 4, 3)
            .fillEllipse(x + 8, y - 1, 4, 3);
          continue;
        }
        const height = 7 + Math.round((8 * step) / state.days);
        g.fillStyle(state.dormant && !state.ready ? 0x97966a : 0x608553);
        g.fillEllipse(x - 4, y - height / 2, 12, 7).fillEllipse(x + 5, y - height / 2 - 4, 13, 7);
        g.fillStyle(0x4f754a).fillRoundedRect(x - 1, y - height + 3, 3, height, 1);
        if (state.ready) {
          const tone = CROPS[crop.id].color;
          g.fillStyle(tone);
          switch (crop.id) {
            case 'watermelon':
            case 'pumpkin':
              g.fillEllipse(x, y, 22, 14);
              g.lineStyle(1, crop.id === 'watermelon' ? 0x84a16d : 0xa96e49, 0.92);
              g.strokeEllipse(x, y, 12, 13);
              break;
            case 'carrot':
            case 'radish':
              g.fillTriangle(x - 7, y - 6, x + 7, y - 6, x + 1, y + 10);
              break;
            case 'cabbage':
            case 'spinach':
              g.fillEllipse(x - 6, y + 1, 13, 10)
                .fillEllipse(x + 6, y, 13, 10)
                .fillEllipse(x, y - 4, 10, 14);
              break;
            default:
              g.fillEllipse(x - 5, y + 1, 9, 9).fillEllipse(x + 4, y + 2, 11, 10);
          }
          g.fillStyle(0xffffff, 0.35).fillEllipse(x - 2, y - 2, 4, 2);
        }
      }
      for (const key of Object.keys(farm?.sprinklers ?? {})) {
        const { x, y } = cellCenter(Number(key));
        g.fillStyle(0x4d493b, 0.26).fillEllipse(x, y + 3, 21, 9);
        g.fillStyle(0x617774).fillRoundedRect(x - 6, y - 8, 12, 12, 3);
        g.fillStyle(0x9cac9a).fillRoundedRect(x - 4, y - 11, 8, 8, 2);
        g.lineStyle(2, 0x506d72).lineBetween(x - 9, y - 8, x + 10, y - 8);
        g.fillStyle(0xb5d4d4, 0.85)
          .fillCircle(x - 10, y - 10, 1.3)
          .fillCircle(x + 11, y - 10, 1.3);
      }
    }
    this.cursor.clear();
    if (game.indoors || game.modal || game.arriving || game.friendChat || game.outdoorMode) {
      this.status.setVisible(false);
      return;
    }
    const aimed = game.aimCell();
    const hovered = pointer ? cellAt(pointer) : -1;
    const index = hovered >= 0 ? hovered : aimed;
    if (!game.layout.garden.editableCell(index)) {
      this.status.setVisible(false);
      return;
    }
    const { x, y } = cellCenter(index);
    const crop = farm?.crops[index];
    const nearby = Math.hypot(game.p.x - x, game.p.y - y) < 74;
    this.status.setVisible(!!crop && nearby);
    if (crop && nearby) {
      const readout = game.farmLabel(index);
      if (this.status.text !== readout) this.status.setText(readout);
      this.status.setPosition(x, y - 28);
    }
    if (!nearby || !game.farmCanAct(index)) return;
    if (game.farmSelection?.op === 'place-sprinkler') {
      this.cursor
        .fillStyle(0xa4dbde, 0.13)
        .fillRoundedRect(x - CELL_W * 1.5, y - CELL_H * 1.5, CELL_W * 3, CELL_H * 3, 11);
    }
    this.cursor.lineStyle(1.7, 0xf9edd2, 0.92).strokeRoundedRect(x - 20, y - 16, 40, 32, 7);
  }
}
