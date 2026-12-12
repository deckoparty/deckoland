// Keyboard, touch joystick and gamepad. Only the HUD and scene read these; the game never binds input itself.
import { TOOLS, type Tool } from '../../shared/gardening';
import type { Game } from '../app';
import { buttonEl, el } from './dom';
import { moveSkillFocus } from './skill-map';

export interface InputActions {
  act(): void;
  equip(tool: Tool): void;
  useSlot(index: number): void;
  cycleSlot(direction: number): void;
  openPanel(name: 'style' | 'menu' | 'bag' | 'map'): void;
  closePanel(): void;
  toggleChat(): void;
  openChat(): void;
  toggleCart(): void;
  /** Leaves the snake hut or the acorn tree. */
  leavePlay(): void;
}

const MOVE_KEYS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'];
/** Jump on the acorn tree. */
const JUMP_KEYS = [' ', 'k'];

// Physical letter keys keep working on Korean layouts without intercepting chat composition.
const PHYSICAL: Record<string, string> = {
  KeyW: 'w',
  KeyA: 'a',
  KeyS: 's',
  KeyD: 'd',
  KeyE: 'e',
  KeyQ: 'q',
  KeyM: 'm',
  KeyN: 'n',
  KeyB: 'b',
};
const keyName = (event: KeyboardEvent): string => PHYSICAL[event.code] ?? event.key.toLowerCase();

export class Input {
  keys = new Set<string>();
  /** Normalized touch-stick vector, or null when released. */
  movePad: { x: number; y: number } | null = null;
  /** Normalized left-stick / d-pad vector, or null when idle. */
  gamePad: { x: number; y: number } | null = null;
  /** The touch jump button or the pad's A button, held. */
  touchJump = false;
  padJump = false;
  gamePadPrev: boolean[] = [];
  private stick?: { id: number; capture: HTMLElement; x: number; y: number; tap?: () => void };
  private readonly pad = el('joystick');
  private readonly nub = el('joystickNub');

  constructor(
    private readonly game: Game,
    private readonly actions: InputActions,
  ) {
    this.bindKeyboard();
    this.bindJoystick();
    this.bindPointerGuards();
  }

  /** True while a standard-mapped gamepad is connected. */
  get padConnected(): boolean {
    return this.gamePadPrev.length > 0;
  }

  /** Jump is held on any device. */
  get jumpHeld(): boolean {
    return this.touchJump || this.padJump || JUMP_KEYS.some((k) => this.keys.has(k));
  }

  get held(): boolean {
    return this.keys.size > 0 || !!this.stick || !!this.gamePad || this.gamePadPrev.some(Boolean);
  }

  clear(): void {
    this.keys.clear();
    this.touchJump = this.padJump = false;
    this.gamePad = null;
    this.releaseStick();
  }

  private bindKeyboard(): void {
    const game = this.game;
    const stage = el('stage');
    stage.addEventListener('pointerdown', () => stage.removeAttribute('data-tab-focus'), true);
    window.addEventListener('keydown', (e) => {
      stage.toggleAttribute('data-tab-focus', e.key === 'Tab');
      if (game.arriving || e.defaultPrevented || el<HTMLDialogElement>('skillPanel').open) return;
      if (e.isTrusted && !e.metaKey && !e.ctrlKey && !e.altKey) game.recordActivity();
      const composing = e.isComposing || game.composing || e.keyCode === 229;
      if (e.key === 'Escape') {
        if (composing) return;
        if ((game.hut || game.climb) && !game.modal) return void this.actions.leavePlay();
        if (game.squirrelTalk && !game.modal) {
          e.preventDefault();
          game.squirrelTalk = null;
          return;
        }
        if (game.modal) this.actions.closePanel();
        else if (game.target && !game.friendChat) {
          e.preventDefault();
          game.stopRoute();
        } else if (game.outdoorMode || game.farmSelection) {
          e.preventDefault();
          game.cancelOutdoor();
          game.farmSelection = null;
        } else if (game.friendChat) {
          e.preventDefault();
          this.actions.toggleChat();
        } else if (game.tool !== 'hand' && !e.repeat) game.equip('hand');
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        game.modal ||
        target?.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '') ||
        (composing && !PHYSICAL[e.code]) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      // Inside the snake hut or on the tree only moving (and jumping), Esc (above) and B's notice do anything.
      if (game.hut || game.climb) {
        const k = keyName(e);
        if (MOVE_KEYS.includes(k) || (game.climb && JUMP_KEYS.includes(k))) {
          e.preventDefault();
          this.keys.add(k);
        } else if (k === 'b' && !e.repeat) this.actions.toggleCart();
        return;
      }
      if (e.key === '/' && !composing && !e.repeat && !game.indoors) {
        e.preventDefault();
        this.actions.openChat();
        return;
      }
      if (game.friendChat) return;
      const k = keyName(e);
      if (MOVE_KEYS.includes(k)) {
        e.preventDefault();
        this.keys.add(k);
        game.route = [];
        game.target = null;
      } else if (k === 'r' && game.outdoorMode && !e.repeat) {
        e.preventDefault();
        game.rotateOutdoor();
      } else if (k === 'e' && !e.repeat) {
        e.preventDefault();
        this.actions.act();
      } else if (!e.repeat && !game.indoors && /^[1-7]$/.test(k)) {
        e.preventDefault();
        if (game.bagGrid) this.actions.useSlot(Number(k) - 1);
        else this.actions.equip(TOOLS[Number(k) - 1]!);
      } else if (!e.repeat && !game.indoors && k === 'q') {
        e.preventDefault();
        this.actions.openPanel('bag');
      } else if (!e.repeat && !game.indoors && k === 'n') {
        e.preventDefault();
        this.actions.openPanel('map');
      } else if (!e.repeat && !game.indoors && k === 'm') {
        e.preventDefault();
        this.actions.openPanel('menu');
      } else if (!e.repeat && !game.indoors && k === 'b') {
        e.preventDefault();
        this.actions.toggleCart();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(keyName(e)));
    window.addEventListener('blur', () => this.clear());
  }

  private releaseStick(): void {
    const stick = this.stick;
    this.stick = undefined;
    this.movePad = null;
    this.nub.style.transform = '';
    delete this.pad.dataset.floating;
    if (stick?.capture.hasPointerCapture(stick.id)) stick.capture.releasePointerCapture(stick.id);
  }

  /** Wait for a drag before committing to either manual movement or the original world tap. */
  worldTouch(e: PointerEvent, canvas: HTMLCanvasElement, tap: () => void): void {
    const game = this.game;
    if (this.stick || game.indoors || game.arriving || game.modal || game.friendChat || game.climb || game.hut) return;
    e.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    if (e.clientX > bounds.left + bounds.width / 2 || e.clientY < bounds.top + bounds.height * 0.38) {
      tap();
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    this.stick = { id: e.pointerId, capture: canvas, x: e.clientX, y: e.clientY, tap };
    this.pad.style.setProperty('--pad-x', `${e.clientX - bounds.left}px`);
    this.pad.style.setProperty('--pad-y', `${e.clientY - bounds.top}px`);
  }

  private bindJoystick(): void {
    const stage = el('stage');
    const move = (e: PointerEvent) => {
      const stick = this.stick;
      if (!stick || stick.id !== e.pointerId) return;
      const x = e.clientX - stick.x;
      const y = e.clientY - stick.y;
      const len = Math.hypot(x, y);
      if (stick.tap) {
        if (len < 8) return;
        stick.tap = undefined;
        this.pad.dataset.floating = '';
        this.game.stopRoute();
      }
      const d = Math.min(1, 24 / Math.max(1, len));
      const speed = len < 4 ? 0 : 1 / Math.max(27, len);
      this.movePad = { x: x * speed, y: y * speed };
      this.nub.style.transform = `translate(${x * d}px,${y * d}px)`;
    };
    const release = (e: PointerEvent) => {
      const stick = this.stick;
      if (!stick || e.pointerId !== stick.id) return;
      this.releaseStick();
      if (e.type === 'pointerup' && Math.hypot(e.clientX - stick.x, e.clientY - stick.y) < 8) stick.tap?.();
    };
    // The hut and climbing game have their own playfields and a fixed control area.
    this.pad.onpointerdown = (e) => {
      if (this.stick || e.button !== 0 || !(this.game.hut || this.game.climb)) return;
      const r = this.pad.getBoundingClientRect();
      this.stick = { id: e.pointerId, capture: this.pad, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this.pad.setPointerCapture(e.pointerId);
      move(e);
      e.preventDefault();
    };
    stage.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      stage.addEventListener(type, release);
    window.addEventListener('resize', () => this.releaseStick());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
  }

  /** The stage ignores right-click, middle-click, wheel zoom and drags outside text fields and scrollable panels. */
  private bindPointerGuards(): void {
    const stage = el('stage');
    const text = (e: Event) => (e.target as Element | null)?.closest('input, textarea, [contenteditable=true]');
    stage.addEventListener(
      'pointerdown',
      (e) => {
        if (e.isTrusted && e.button === 0) this.game.recordActivity();
        if (e.button > 0 && !text(e)) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      { capture: true },
    );
    // Accessibility activation can arrive without a pointerdown or keydown.
    stage.addEventListener(
      'click',
      (e) => {
        if (e.isTrusted && e.detail === 0) this.game.recordActivity();
      },
      { capture: true },
    );
    stage.addEventListener('auxclick', (e) => {
      if (!text(e)) e.preventDefault();
    });
    stage.addEventListener('contextmenu', (e) => {
      if (!text(e)) e.preventDefault();
    });
    stage.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey || (e.target as Element).closest('#log,.panel,dialog,select,input,textarea')) return;
        e.preventDefault();
      },
      { passive: false },
    );
    stage.addEventListener('dragstart', (e) => {
      if (!(e.target as Element).closest('input, textarea')) e.preventDefault();
    });
  }

  /** Reads the gamepad once per frame: B closes, A acts, X waves, Y opens the wardrobe, stick/d-pad move. */
  poll(): void {
    const game = this.game;
    let gp: Gamepad | undefined;
    try {
      gp = [...(navigator.getGamepads?.() ?? [])].find((p): p is Gamepad => !!p?.connected && p.mapping === 'standard');
    } catch {
      gp = undefined;
    }
    if (!gp) {
      this.gamePad = null;
      this.padJump = false;
      this.gamePadPrev = [];
      return;
    }
    const buttons = gp.buttons.map((b) => b.pressed);
    const pressed = (i: number) => !!buttons[i] && !this.gamePadPrev[i];
    if (game.arriving) {
      const setup = document.querySelector<HTMLDialogElement>('#arrival.setup[open]');
      this.gamePad = null;
      if (setup) {
        const controls = Array.from(setup.querySelectorAll<HTMLElement>('button, input')).filter(
          (el) => el.getClientRects().length > 0 && !el.matches(':disabled'),
        );
        const active = document.activeElement;
        if (pressed(1)) setup.dispatchEvent(new Event('cancel', { cancelable: true }));
        else if (pressed(0) && active instanceof HTMLElement && controls.includes(active)) {
          if (active.matches('input:not([type="radio"], [type="color"])')) active.focus();
          else active.click();
        } else if (
          active instanceof HTMLInputElement &&
          (active.name === 'arrival-terrain' || active.name === 'starter-house-style') &&
          (pressed(14) || pressed(15))
        ) {
          const choices = controls.filter((el) => el instanceof HTMLInputElement && el.name === active.name);
          const index = choices.indexOf(active);
          const next = choices[(index + (pressed(15) ? 1 : -1) + choices.length) % choices.length];
          next?.focus();
          next?.click();
        } else if (controls.length && (pressed(12) || pressed(13) || pressed(14) || pressed(15))) {
          const i = controls.indexOf(active as HTMLElement);
          const forward = pressed(13) || pressed(15);
          const next =
            i < 0 ? (forward ? 0 : controls.length - 1) : (i + (forward ? 1 : -1) + controls.length) % controls.length;
          controls[next]?.focus();
        }
      }
      this.gamePadPrev = buttons;
      return;
    }

    if (buttons.some((_, i) => pressed(i))) game.recordActivity();
    const skillMap = el<HTMLDialogElement>('skillPanel');
    if (skillMap.open) {
      if (pressed(1)) skillMap.close();
      else if (pressed(0) && document.activeElement instanceof HTMLButtonElement) document.activeElement.click();
      else if (pressed(12)) moveSkillFocus(skillMap, 'ArrowUp');
      else if (pressed(13)) moveSkillFocus(skillMap, 'ArrowDown');
      else if (pressed(14)) moveSkillFocus(skillMap, 'ArrowLeft');
      else if (pressed(15)) moveSkillFocus(skillMap, 'ArrowRight');
      this.gamePad = null;
      this.gamePadPrev = buttons;
      return;
    }
    if (game.hut || game.climb) {
      if (pressed(1) || pressed(9)) this.actions.leavePlay();
      this.padJump = !!buttons[0];
      const x = (buttons[15] ? 1 : 0) - (buttons[14] ? 1 : 0) + (gp.axes[0] ?? 0);
      const y = (buttons[13] ? 1 : 0) - (buttons[12] ? 1 : 0) + (gp.axes[1] ?? 0);
      this.gamePad = Math.hypot(x, y) > 0.23 ? { x, y } : null;
      this.gamePadPrev = buttons;
      return;
    }
    if (game.friendChat) {
      if (pressed(1)) this.actions.toggleChat();
      this.gamePad = null;
      this.gamePadPrev = buttons;
      return;
    }
    if (pressed(9) && !game.indoors) {
      if (game.modal) this.actions.closePanel();
      else this.actions.openPanel('menu');
    }
    if (pressed(1)) {
      if (game.modal) this.actions.closePanel();
      else if (game.route.length) game.stopRoute();
      else if (game.indoors) this.actions.act();
      else if (game.tool !== 'hand') game.equip('hand');
    }
    const active = document.activeElement;
    if (game.modal) {
      if (
        game.modal === 'map' &&
        (pressed(12) || pressed(13) || pressed(14) || pressed(15) || (pressed(0) && active === el('fullMap')))
      ) {
        const map = el('fullMap');
        map.focus();
        const key = pressed(0)
          ? 'Enter'
          : pressed(12)
            ? 'ArrowUp'
            : pressed(13)
              ? 'ArrowDown'
              : pressed(14)
                ? 'ArrowLeft'
                : 'ArrowRight';
        map.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      } else if (pressed(0) && active instanceof HTMLButtonElement) active.click();
      else if (pressed(12) || pressed(13)) {
        const controls = [
          ...el('drawer').querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
            'button,select,input',
          ),
        ].filter((n) => n.getClientRects().length && !n.disabled);
        if (controls.length) {
          const i = controls.indexOf(active as HTMLButtonElement);
          controls[(i + (pressed(13) ? 1 : -1) + controls.length) % controls.length]!.focus();
        }
      }
      this.gamePad = null;
    } else if (!['INPUT', 'TEXTAREA'].includes(active?.tagName ?? '')) {
      if (pressed(0)) this.actions.act();
      const scroll = Number(pressed(5)) - Number(pressed(4));
      if (scroll) {
        if (game.bagGrid) this.actions.cycleSlot(scroll);
        else this.actions.equip(TOOLS[(TOOLS.indexOf(game.tool) + TOOLS.length + scroll) % TOOLS.length]!);
      }
      if (pressed(2) && !buttonEl('wave').hidden) buttonEl('wave').click();
      if (pressed(3) && !game.indoors) this.actions.openPanel('style');
      const x = (buttons[15] ? 1 : 0) - (buttons[14] ? 1 : 0) + (gp.axes[0] ?? 0);
      const y = (buttons[13] ? 1 : 0) - (buttons[12] ? 1 : 0) + (gp.axes[1] ?? 0);
      const len = Math.hypot(x, y);
      const dead = 0.23;
      if (!game.indoors && len > dead) {
        game.recordActivity();
        const v = Math.min(1, (len - dead) / (1 - dead));
        this.gamePad = { x: (x / len) * v, y: (y / len) * v };
        if (game.route.length) {
          game.route = [];
          game.target = null;
        }
      } else this.gamePad = null;
    } else this.gamePad = null;
    this.gamePadPrev = buttons;
  }
}
