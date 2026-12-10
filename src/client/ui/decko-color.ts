import { avatarColor } from '../../shared/avatar';

const colors = [
  ['단풍', '#df6351'],
  ['귤', '#e9ad52'],
  ['새잎', '#8fa65b'],
  ['바다', '#557cca'],
  ['라일락', '#aa85bb'],
  ['크림', '#f0dfb8'],
] as const;

export function deckoColor(mount: HTMLElement, changed: (color: string) => void) {
  const field = document.createElement('fieldset');
  field.className = 'decko-colors';
  const legend = document.createElement('legend');
  legend.textContent = '덱코 색';
  const selected = document.createElement('span');
  legend.append(selected);

  const swatches = document.createElement('div');
  swatches.className = 'decko-swatches';
  const details = document.createElement('details');
  const toggle = document.createElement('summary');
  toggle.textContent = '직접 고르기';
  const custom = document.createElement('label');
  custom.className = 'decko-custom-color';
  custom.textContent = '내 색';
  const picker = document.createElement('input');
  picker.type = 'color';
  picker.id = `${mount.id}-custom`;
  custom.append(picker);
  details.append(toggle, custom);

  const choices = colors.map(([name, color]) => {
    const label = document.createElement('label');
    label.title = name;
    label.style.setProperty('--swatch', color);
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = `${mount.id}-preset`;
    radio.value = color;
    radio.setAttribute('aria-label', name);
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    label.append(radio, dot);
    swatches.append(label);
    radio.onchange = () => {
      if (!radio.checked) return;
      update(color);
      details.open = false;
      changed(color);
    };
    return { name, radio };
  });

  function update(color: string): void {
    picker.value = avatarColor(color);
    for (const { radio } of choices) radio.checked = radio.value === picker.value;
    selected.textContent = choices.find(({ radio }) => radio.checked)?.name ?? '내 색';
  }

  picker.oninput = () => {
    update(picker.value);
    changed(picker.value);
  };
  field.append(legend, swatches, details);
  mount.replaceChildren(field);

  return {
    get value() {
      return picker.value;
    },
    reset(color: string) {
      details.open = false;
      update(color);
    },
  };
}
