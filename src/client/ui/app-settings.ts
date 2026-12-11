// The compact house settings: a centred card with tabs (general, worlds, updates).
import type { Game } from '../app';
import { CHANGELOG } from '../changelog';
import { applyUpdate, checkUpdate, DESKTOP_WALK } from '../desktop';
import { buttonEl, el, inputEl } from './dom';

const KEY = 'deckoland-dark';

/** Night mode is remembered, and applied before the first paint so the intro never flashes bright. */
export function applySavedTheme(): void {
  document.documentElement.classList.toggle('dark', localStorage.getItem(KEY) === '1');
}

const STATUS = {
  unavailable: '이 버전은 자동 업데이트를 지원하지 않아요.',
  latest: '최신 버전이에요.',
  ready: '새 버전을 받아 두었어요. 지금 설치할 수 있어요.',
} as const;

export function mountAppSettings(game: Game): void {
  const box = el('appSettings');
  const button = buttonEl('appSettingsButton');
  const panel = el('appSettingsPanel');
  const dark = inputEl('darkMode');
  dark.checked = document.documentElement.classList.contains('dark');
  const tabs = [...panel.querySelectorAll<HTMLButtonElement>('[data-tab]')];
  const pick = (name: string): void => {
    for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
    for (const pane of panel.querySelectorAll<HTMLElement>('[data-pane]')) pane.hidden = pane.dataset.pane !== name;
  };
  const nameInput = inputEl('appName');
  el('appRename').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = nameInput.value.normalize('NFC').trim();
    const status = el('appRenameStatus');
    if (!name) {
      status.textContent = '이름을 입력해 주세요.';
      return;
    }
    if (game.netStatus !== 'solo') {
      status.textContent = game.locationAction('rename', { name })
        ? '이름을 저장하는 중이에요.'
        : '지금은 저장할 수 없어요. 잠시 뒤 다시 시도해 주세요.';
      return;
    }
    game.state.name = name;
    game.save();
    status.textContent = '이름을 바꿨어요.';
  });
  const open = (on: boolean): void => {
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
    if (on) {
      pick('general');
      nameInput.value = game.state.name;
      el('appRenameStatus').textContent = '';
    }
  };
  button.onclick = () => open(panel.hidden !== false);
  buttonEl('appSettingsClose').onclick = () => open(false);
  for (const tab of tabs) tab.onclick = () => pick(tab.dataset.tab ?? 'general');
  dark.onchange = () => {
    document.documentElement.classList.toggle('dark', dark.checked);
    localStorage.setItem(KEY, dark.checked ? '1' : '0');
  };

  const log = el('changelog');
  for (const entry of CHANGELOG) {
    const item = document.createElement('li');
    const head = document.createElement('b');
    head.textContent = `v${entry.version}`;
    const date = document.createElement('small');
    date.textContent = entry.date;
    const notes = document.createElement('ul');
    for (const text of entry.notes) {
      const note = document.createElement('li');
      note.textContent = text;
      notes.append(note);
    }
    item.append(head, date, notes);
    log.append(item);
  }

  // Only the updater controls need the packaged Windows app.
  if (DESKTOP_WALK) {
    el('updateTools').hidden = false;
    const status = el('updateStatus');
    const apply = buttonEl('updateApply');
    const check = buttonEl('updateCheck');
    check.onclick = async () => {
      check.disabled = true;
      status.textContent = '확인하는 중…';
      try {
        const info = await checkUpdate();
        if (info) {
          el('appVersion').textContent = info.version;
          status.textContent = STATUS[info.state];
          apply.hidden = info.state !== 'ready';
        }
      } catch {
        status.textContent = '확인하지 못했어요. 잠시 뒤에 다시 해 주세요.';
      }
      check.disabled = false;
    };
    apply.onclick = () => {
      apply.disabled = true;
      status.textContent = '업데이트를 설치하려고 앱을 닫아요…';
      void applyUpdate().catch(() => {
        status.textContent = '설치하지 못했어요. 다시 확인해 주세요.';
        apply.disabled = false;
      });
    };
  }

  const skills = el('skillPanel');
  const skillButton = buttonEl('skillButton');
  const skillClose = buttonEl('skillClose');
  const openSkills = (on: boolean, restoreFocus = true): void => {
    skills.hidden = !on;
    skillButton.setAttribute('aria-expanded', String(on));
    if (on) skillClose.focus();
    else if (restoreFocus) skillButton.focus();
  };
  skillButton.onclick = () => openSkills(skills.hidden !== false);
  skillClose.onclick = () => openSkills(false);
  panel.addEventListener('pointerdown', (event) => {
    if (event.target === panel) {
      open(false);
      button.focus();
    }
  });
  skills.addEventListener('pointerdown', (event) => {
    if (event.target === skills) openSkills(false);
  });
  document.addEventListener('keydown', (event) => {
    if (!skills.hidden && event.key === 'Tab') {
      event.preventDefault();
      skillClose.focus();
    }
    if (event.key !== 'Escape') return;
    if (!skills.hidden) openSkills(false);
    if (!panel.hidden) {
      open(false);
      button.focus();
    }
  });
  // Only the house screen has a settings tab.
  setInterval(() => {
    const show = Boolean(game.indoors) && !game.modal && !game.arriving;
    if (box.hidden === show) box.hidden = !show;
    if (!show && !panel.hidden) open(false);
    if (!show && !skills.hidden) openSkills(false, false);
  }, 200);
}
