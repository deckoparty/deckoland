// The desktop shell (Tauri) wraps this same page. Outside it, `?app` only previews the small window.
import type { PropsPainter } from './render/props';

type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

interface TauriWindow {
  __TAURI_INTERNALS__?: { invoke: Invoke };
}

const tauri = (globalThis as unknown as TauriWindow).__TAURI_INTERNALS__;

/** True inside the desktop app window. */
export const DESKTOP = !!tauri;
/** Only the Windows bundle has the opt-in interactive desktop overlay. */
export const DESKTOP_WALK = DESKTOP && /^Win/i.test(navigator.platform);
/** Keep the complete offline game in the existing non-Windows bundle. */
export const APP_MODE = !__IOS_SOLO__ && (DESKTOP_WALK || new URLSearchParams(location.search).has('app'));

/** A cropped picture of the player's Decko, exactly as dressed in the game, for the desktop overlay. */
export function petImage(painter: PropsPainter, kind: string, accessory: string, color: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 344;
  painter.portrait(canvas, kind, accessory, color);
  const g = canvas.getContext('2d');
  if (!g) return canvas.toDataURL('image/png');
  const { data, width, height } = g.getImageData(0, 0, canvas.width, canvas.height);
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]! > 8) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < x0) return canvas.toDataURL('image/png');
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d')?.drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/** Sends the Decko out for a walk on the real desktop. False when this is not the desktop app. */
export async function startWalk(image: string, name: string): Promise<boolean> {
  if (!tauri || !DESKTOP_WALK) return false;
  try {
    await tauri.invoke('start_walk', { pet: { image, name } });
    return true;
  } catch {
    return false;
  }
}
