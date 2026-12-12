import { type Catches, FISH, FISH_IDS, type FishId, waterLabels } from '../../shared/fishing';
import { el } from './dom';

const WATER_RING = { river: '#6aa6c8', pond: '#79b27a', sea: '#4c8fa0' } as const;

// The app's badge collection and the bag's catch records use the same fish stamps.
function stamp(id?: FishId): string {
  const species = id && FISH[id];
  const ring = species && WATER_RING[species.water];
  const s = species && Math.min(species.size, 1.1);
  return species
    ? `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#fff8e7" stroke="${ring}" stroke-width="3"/><g transform="translate(24 24) scale(${s}) translate(-24 -24)"><path d="M33 24 42 17v14z" fill="${species.color}"/><ellipse cx="22" cy="24" rx="13" ry="8" fill="${species.color}"/><path d="M20 17c3 4 3 10 0 14" fill="none" stroke="${species.accent}" stroke-width="2.6" stroke-linecap="round"/><circle cx="14.5" cy="22" r="1.7" fill="#3a2a1c"/></g></svg>`
    : `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#e9dfc8" stroke="#cdbf9f" stroke-width="3" stroke-dasharray="4 4"/><g opacity=".45"><path d="M33 24 42 17v14z" fill="#b9ab8c"/><ellipse cx="22" cy="24" rx="13" ry="8" fill="#b9ab8c"/></g></svg>`;
}

export function drawJournal({ fish, catches }: { fish: number; catches: Catches }, latest?: FishId): void {
  const entries = FISH_IDS.filter((id) => (catches[id] ?? 0) > 0);
  const recent = latest && entries.includes(latest) ? latest : undefined;
  if (recent) {
    entries.splice(entries.indexOf(recent), 1);
    entries.unshift(recent);
  }
  el('fishingJournalCount').textContent = `${entries.length} / ${FISH_IDS.length}종`;
  el('fishingJournalTip').textContent = recent
    ? `최근에 잡은 물고기: ${FISH[recent].name}`
    : fish
      ? '물가, 날씨, 시간에 따라 다른 물고기가 나타나요.'
      : '낚싯대를 들고 물가에 가 보세요.';
  const list = el('fishingCatches');
  list.replaceChildren();
  const add = (count: number, id?: FishId) => {
    const row = document.createElement('li');
    row.innerHTML = stamp(id);
    const label = document.createElement('span');
    label.textContent = id ? `${FISH[id].name} · ${waterLabels[FISH[id].water]}` : '예전에 잡은 물고기';
    const qty = document.createElement('b');
    qty.textContent = `${count}마리`;
    row.append(label, qty);
    list.append(row);
  };
  for (const id of entries) add(catches[id]!, id);
  const old = fish - entries.reduce((sum, id) => sum + catches[id]!, 0);
  if (old > 0) add(old);
}

export function drawDex(catches: Catches): void {
  const wall = el('dexBadges');
  wall.replaceChildren();
  for (const id of FISH_IDS) {
    const species = FISH[id];
    const got = (catches[id] ?? 0) > 0;
    const badge = document.createElement('span');
    badge.className = 'dex-badge';
    badge.setAttribute('role', 'listitem');
    badge.dataset.got = String(got);
    badge.setAttribute('aria-label', got ? `${species.name}, ${catches[id]}마리` : '아직 못 잡은 물고기');
    badge.title = got ? species.name : '?';
    badge.innerHTML = stamp(got ? id : undefined);
    wall.append(badge);
  }
}
