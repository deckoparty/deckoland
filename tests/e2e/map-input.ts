import type { Page } from '@playwright/test';

/** Project a real landmark (or an offset within its text) onto the visible chart. */
export async function onMap(page: Page, key: string, dx = 0, dy = -5) {
  return page.locator('#fullMap').evaluate(
    (canvas: HTMLCanvasElement, { key, dx, dy }) => {
      const bounds = window.deckoTest.bounds;
      const q = window.deckoTest.places[key]!;
      const scale = Math.min((canvas.width - 12) / bounds.w, (canvas.height - 12) / bounds.h);
      const x = (canvas.width - bounds.w * scale) / 2 + (q.x - bounds.x) * scale + dx;
      const y = (canvas.height - bounds.h * scale) / 2 + (q.y - bounds.y) * scale + dy;
      return { x: (x * canvas.clientWidth) / canvas.width, y: (y * canvas.clientHeight) / canvas.height };
    },
    { key, dx, dy },
  );
}

export async function pickPlace(page: Page, key: string, touch = false) {
  const map = page.locator('#fullMap');
  await map.waitFor({ state: 'visible' });
  const position = await onMap(page, key);
  if (touch) await map.tap({ position });
  else await map.click({ position });
}
