import { buttonEl, el } from './dom';

const SKILLS = {
  coin: ['코인 더 빨리 쌓기', '일하는 동안 받는 코인을 늘리는 기능이에요.'],
  farm: ['농사 더 빠르게', '작물이 자라는 데 걸리는 시간을 줄이는 기능이에요.'],
  walk: ['속도 올리기', '덱코의 걷는 속도를 높이는 기능이에요.'],
} as const;
type Direction = 'ArrowUp' | 'ArrowRight' | 'ArrowDown' | 'ArrowLeft';
const DIRECTIONS: Record<Direction, readonly [number, number]> = {
  ArrowUp: [0, -1],
  ArrowRight: [1, 0],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
};

function nodes(dialog: HTMLDialogElement): HTMLButtonElement[] {
  return [...dialog.querySelectorAll<HTMLButtonElement>('[data-skill]')];
}
function focusNode(dialog: HTMLDialogElement, target: HTMLButtonElement): void {
  for (const node of nodes(dialog)) node.tabIndex = node === target ? 0 : -1;
  target.focus({ preventScroll: true });
}
function center(button: HTMLButtonElement): [number, number] {
  const rect = button.getBoundingClientRect();
  return [rect.x + rect.width / 2, rect.y + rect.height / 2];
}

/** Spatial keyboard/controller navigation focuses only; confirm selects the named idea. */
export function moveSkillFocus(dialog: HTMLDialogElement, direction: Direction): void {
  const buttons = nodes(dialog);
  const from = buttons.find((node) => node === document.activeElement);
  if (!from) {
    const target = buttons.find((node) => node.tabIndex === 0) ?? buttons[0];
    if (target) focusNode(dialog, target);
    return;
  }
  const [x, y] = center(from);
  const [dx, dy] = DIRECTIONS[direction];
  let nearest: HTMLButtonElement | undefined;
  let best = Number.POSITIVE_INFINITY;
  for (const node of buttons) {
    if (node === from) continue;
    const [px, py] = center(node);
    const ahead = (px - x) * dx + (py - y) * dy;
    if (ahead <= 12) continue;
    const across = Math.abs((px - x) * dy - (py - y) * dx);
    const score = ahead + across * 1.45;
    if (score < best) {
      best = score;
      nearest = node;
    }
  }
  if (nearest) focusNode(dialog, nearest);
}

export function mountSkillMap() {
  const dialog = el<HTMLDialogElement>('skillPanel');
  const trigger = buttonEl('skillButton');
  const closeButton = buttonEl('skillClose');
  const title = el('skillDetail');
  const description = el('skillDescription');
  const buttons = nodes(dialog);
  let selected = buttons[0]!;
  let returnFocus = true;
  const close = (restoreFocus = true): void => {
    returnFocus = restoreFocus;
    if (dialog.open) dialog.close();
  };
  for (const node of buttons) {
    node.onclick = () => {
      selected = node;
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === node));
      const [label, note] = SKILLS[node.dataset.skill as keyof typeof SKILLS];
      title.textContent = label;
      description.textContent = note;
      focusNode(dialog, node);
    };
  }
  trigger.onclick = () => {
    if (dialog.open) return;
    returnFocus = true;
    dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    focusNode(dialog, selected);
  };
  closeButton.onclick = () => close();
  dialog.addEventListener('close', () => {
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  });
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (Object.hasOwn(DIRECTIONS, event.key)) {
      event.preventDefault();
      moveSkillFocus(dialog, event.key as Direction);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      if (document.activeElement === closeButton)
        focusNode(dialog, buttons.find((node) => node.tabIndex === 0) ?? selected);
      else closeButton.focus({ preventScroll: true });
    }
  });
  return { dialog, close };
}
