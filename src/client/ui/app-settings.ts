// The small settings tab of the app window: for now just night mode, which dims the intro and the house.
import type { Game } from '../app';
import { buttonEl, el, inputEl } from './dom';

const KEY = 'deckoland-dark';

/** Night mode is remembered, and applied before the first paint so the intro never flashes bright. */
export function applySavedTheme(): void {
  document.documentElement.classList.toggle('dark', localStorage.getItem(KEY) === '1');
}

export function mountAppSettings(game: Game): void {
  const box = el('appSettings');
  const button = buttonEl('appSettingsButton');
  const panel = el('appSettingsPanel');
  const dark = inputEl('darkMode');
  dark.checked = document.documentElement.classList.contains('dark');
  const open = (on: boolean): void => {
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
  };
  button.onclick = () => open(panel.hidden !== false);
  dark.onchange = () => {
    document.documentElement.classList.toggle('dark', dark.checked);
    localStorage.setItem(KEY, dark.checked ? '1' : '0');
  };
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && event.target instanceof Node && !box.contains(event.target)) open(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) open(false);
  });
  // Only the house screen has a settings tab.
  setInterval(() => {
    const show = Boolean(game.indoors) && !game.modal;
    if (box.hidden === show) box.hidden = !show;
    if (!show && !panel.hidden) open(false);
  }, 200);
}
