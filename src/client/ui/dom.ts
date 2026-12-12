// Typed lookups for the HUD elements declared in index.html.
export function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id} in index.html`);
  return node as T;
}

export function canvasEl(id: string): HTMLCanvasElement {
  return el<HTMLCanvasElement>(id);
}

export function inputEl(id: string): HTMLInputElement {
  return el<HTMLInputElement>(id);
}

export function buttonEl(id: string): HTMLButtonElement {
  return el<HTMLButtonElement>(id);
}
