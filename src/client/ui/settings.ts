import { TIME_NAMES } from '../../shared/island-sky';
import { SEASON_NAMES } from '../../shared/seasons';
import type { Game, Profile } from '../app';
import { buttonEl, el } from './dom';

export function mountSettings(game: Game) {
  function options<K extends 'time' | 'weather' | 'season' | 'cameraRange'>(
    key: K,
    labels: Record<Profile[K], string>,
  ) {
    const group = el(key === 'cameraRange' ? key : `set-${key}`);
    const buttons = (Object.keys(labels) as Profile[K][]).map((value) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.value = value;
      option.textContent = labels[value];
      option.onclick = () => {
        if (game.owner && key !== 'cameraRange') return;
        game.state[key] = value;
        game.saveView();
        sync();
      };
      group.append(option);
      return option;
    });
    function sync() {
      const locked = !!game.owner && key !== 'cameraRange';
      for (const button of buttons) {
        button.disabled = locked;
        button.setAttribute('aria-pressed', String(button.value === (locked ? 'auto' : game.state[key])));
      }
    }
    return sync;
  }

  const syncOptions = [
    options('time', { auto: '자동', ...TIME_NAMES }),
    options('weather', { auto: '자동', clear: '맑음', rain: '비', snow: '눈' }),
    options('season', { auto: '자동', ...SEASON_NAMES }),
    options('cameraRange', { near: '가까이', wide: '넓게' }),
  ];
  const motion = buttonEl('lowMotion');
  const sound = buttonEl('sound');
  const controls = buttonEl('showControls');
  const guide = el('controlGuide');
  controls.onclick = () => {
    guide.hidden = !guide.hidden;
    controls.setAttribute('aria-expanded', String(!guide.hidden));
    if (!guide.hidden) guide.scrollIntoView({ block: 'nearest' });
  };
  motion.onclick = () => {
    game.state.lowMotion = !game.state.lowMotion;
    motion.setAttribute('aria-pressed', String(game.state.lowMotion));
    game.saveView();
  };
  sound.onclick = () => {
    try {
      sound.setAttribute('aria-pressed', String(game.sound.toggle()));
    } catch {
      game.notice('이 브라우저에서는 효과음을 켤 수 없어요.');
    }
  };

  return () => {
    for (const sync of syncOptions) sync();
    el('season-hint').textContent = game.owner
      ? '함께 사는 마을에서는 모두 같은 하늘을 바라봐요.'
      : '화면만 바뀌어요. 자동으로 두면 마을 달력을 따라가요.';
    el('cameraRangeRow').hidden = !game.gearMode;
    motion.setAttribute('aria-pressed', String(game.state.lowMotion));
    sound.setAttribute('aria-pressed', String(game.sound.enabled));
    guide.hidden = true;
    controls.setAttribute('aria-expanded', 'false');
    el('skySettings').parentElement!.scrollTop = 0;
  };
}
