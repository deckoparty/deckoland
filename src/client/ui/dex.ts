// The fishing dex in the manual: a wall of badges, no text. A caught species shows its fish, the rest stay dim outlines.

import { FISH, FISH_IDS } from '../../shared/fishing';
import { el } from './dom';

// The dex is a wall of badges: a caught species shows its fish, the rest stay as dim outlines.
const WATER_RING = { river: '#6aa6c8', pond: '#79b27a', sea: '#4c8fa0' } as const;
export function drawDex(catches: Readonly<Record<string, number | undefined>>): void {
  const wall = el('dexBadges');
  wall.replaceChildren();
  for (const id of FISH_IDS) {
    const species = FISH[id];
    const got = (catches[id] ?? 0) > 0;
    const ring = WATER_RING[species.water as keyof typeof WATER_RING] ?? '#c6ad8b';
    const badge = document.createElement('span');
    badge.className = 'dex-badge';
    badge.setAttribute('role', 'listitem');
    badge.dataset.got = String(got);
    badge.setAttribute('aria-label', got ? `${species.name}, ${catches[id]}마리` : '아직 못 잡은 물고기');
    badge.title = got ? species.name : '?';
    const s = species.size;
    badge.innerHTML = got
      ? `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#fff8e7" stroke="${ring}" stroke-width="3"/><g transform="translate(24 24) scale(${s}) translate(-24 -24)"><path d="M33 24 42 17v14z" fill="${species.color}"/><ellipse cx="22" cy="24" rx="13" ry="8" fill="${species.color}"/><path d="M20 17c3 4 3 10 0 14" fill="none" stroke="${species.accent}" stroke-width="2.6" stroke-linecap="round"/><circle cx="14.5" cy="22" r="1.7" fill="#3a2a1c"/></g></svg>`
      : `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#e9dfc8" stroke="#cdbf9f" stroke-width="3" stroke-dasharray="4 4"/><g opacity=".45"><path d="M33 24 42 17v14z" fill="#b9ab8c"/><ellipse cx="22" cy="24" rx="13" ry="8" fill="#b9ab8c"/></g></svg>`;
    wall.append(badge);
  }
}
