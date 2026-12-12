import type { Game } from '../app';
import type { PropsPainter } from '../render/props';
import { deckoColor } from './decko-color';
import { canvasEl, el } from './dom';

const choices = {
  kind: { red: '둥근형', yellow: '물결형', blue: '긴형', green: '납작형' },
  accessory: { none: '없음', leaf: '새싹', flower: '꽃', glasses: '안경' },
  roof: { original: '기본', coral: '벽돌색', mint: '녹회색', blue: '청회색', plum: '회보라' },
  decor: { none: '기본', lamp: '작은 등', planter: '꽃화분' },
};

export function mountWardrobe(game: Game, painter: PropsPainter) {
  // Changes stay in the draft until the player applies both the outfit and the house.
  const dye = deckoColor(el('avatarColor'), (color) => {
    if (!game.draft) return;
    game.draft.color = color;
    drawAvatar();
  });

  function row(key: keyof typeof choices, redraw: () => void) {
    const group = el(key);
    const house = key === 'roof' || key === 'decor';
    const buttons = Object.entries(choices[key]).map(([value, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.value = value;
      const art = document.createElement('canvas');
      art.width = house ? 192 : 120;
      art.height = house ? 150 : 90;
      art.setAttribute('aria-hidden', 'true');
      button.append(art, label);
      button.onclick = () => {
        if (!game.draft) return;
        game.draft[key] = value;
        redraw();
      };
      group.append(button);
      return { button, art, value };
    });
    return (draw: (art: HTMLCanvasElement, value: string) => void) => {
      for (const { button, art, value } of buttons) {
        button.setAttribute('aria-pressed', String(game.draft?.[key] === value));
        draw(art, value);
      }
    };
  }

  const shapes = row('kind', drawAvatar);
  const hats = row('accessory', drawAvatar);
  const roofs = row('roof', drawHouse);
  const decorations = row('decor', drawHouse);

  function drawAvatar() {
    if (!game.draft) return;
    const { kind, accessory, color } = game.draft;
    painter.portrait(canvasEl('portrait'), kind, accessory, color);
    shapes((art, value) => painter.portrait(art, value, 'none', color));
    hats((art, value) => painter.portrait(art, kind, value, color));
  }

  function drawHouse() {
    if (!game.draft) return;
    const { roof, decor } = game.draft;
    const shape = game.homeStyleAt(game.slot);
    painter.housePreview(canvasEl('housePreview'), game.slot, roof, decor, shape);
    roofs((art, value) => painter.housePreview(art, game.slot, value, 'none', shape));
    decorations((art, value) => painter.housePreview(art, game.slot, roof, value, shape));
  }

  return () => {
    if (!game.draft) return;
    dye.reset(game.draft.color);
    drawAvatar();
    drawHouse();
  };
}
