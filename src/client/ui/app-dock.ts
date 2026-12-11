// App window dock extras: the toolbox popover (pick one of four real tools) and the camera.

import type { Tool } from '../../shared/gardening';
import type { Game } from '../app';
import { buttonEl, el } from './dom';

/** Wires the toolbox popover and the camera tile; returns the sync that keeps the dock icon on the held tool. */
export function setupAppDock(game: Game, equip: (tool: Tool) => void, closePanel: () => void): () => void {
  const TOOLS: [Tool, string, string][] = [
    ['axe', '도끼', '<path d="M14.5 4.5 6 20M10.5 8.5c3-2.6 7-2.4 9 .8-3.2 1.6-6.6 1.2-9-.8z"/>'],
    ['pickaxe', '곡괭이', '<path d="M12 7 6 20M4 10c4-5.5 12-5.5 16 0"/>'],
    ['hoe', '괭이', '<path d="M17 4 6 20M14 6l6 4-3 3-5-4"/>'],
    ['rod', '낚싯대', '<path d="M4 20C8 11 13 7 20 5v10a2 2 0 0 1-4 0m-9 1 2 2"/>'],
  ];
  const pick = el('toolPick');
  const dockTools = buttonEl('dockTools');
  const dockToolsArt = dockTools.innerHTML;
  const syncDockTool = (): void => {
    const current = TOOLS.find(([tool]) => tool === game.tool);
    const art = current ? `<svg viewBox="0 0 24 24" aria-hidden="true">${current[2]}</svg>` : dockToolsArt;
    if (dockTools.dataset.art !== (current?.[0] ?? '')) {
      dockTools.innerHTML = art;
      dockTools.dataset.art = current?.[0] ?? '';
    }
    dockTools.setAttribute('aria-label', current ? `도구함 (${current[1]})` : '도구함');
    dockTools.setAttribute('aria-pressed', String(!!current));
  };
  const closePick = (): void => {
    pick.hidden = true;
    dockTools.setAttribute('aria-expanded', 'false');
  };
  for (const [tool, name, glyph] of TOOLS) {
    const option = document.createElement('button');
    option.type = 'button';
    option.dataset.pickTool = tool;
    option.setAttribute('aria-label', name);
    option.title = name;
    option.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph}</svg>`;
    option.onclick = () => {
      equip(game.tool === tool ? 'hand' : tool);
      closePick();
      syncDockTool();
    };
    pick.append(option);
  }
  dockTools.onclick = () => {
    pick.hidden = !pick.hidden;
    dockTools.setAttribute('aria-expanded', String(!pick.hidden));
    for (const option of pick.querySelectorAll<HTMLButtonElement>('[data-pick-tool]'))
      option.setAttribute('aria-pressed', String(option.dataset.pickTool === game.tool));
  };
  document.addEventListener('pointerdown', (event) => {
    if (
      !pick.hidden &&
      event.target instanceof Node &&
      !pick.contains(event.target) &&
      !dockTools.contains(event.target)
    )
      closePick();
  });
  syncDockTool();
  buttonEl('tileCamera').onclick = () => {
    closePanel();
    // Wait for the drawer to close and the next frame to be drawn, then keep what is on screen.
    setTimeout(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#field canvas');
      if (!canvas) return;
      requestAnimationFrame(() => {
        const link = document.createElement('a');
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        link.download = `deckoland-${stamp}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        game.notice('사진을 찍었어요.');
      });
    }, 250);
  };
  return syncDockTool;
}
