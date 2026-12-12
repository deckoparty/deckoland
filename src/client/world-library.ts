import { ROOM_PATTERN, TOKEN_PATTERN } from '../shared/content';

import { previewPrefix } from './preview-mode';

export const LEGACY_SOLO = `${previewPrefix}decko-village-riverside-v2`;
const LEGACY_TOKENS = `${LEGACY_SOLO}-room-tokens`;
const LIBRARY_KEY = `${previewPrefix}deckoland-worlds`;
const IDENTITY_KEY = `${previewPrefix}deckoland-identity`;
export const VIEW_KEY = `${previewPrefix}deckoland-view`;

export interface Identity {
  name: string;
  kind: string;
  color: string;
}

export interface SharedWorld {
  mode: 'shared';
  id: string;
  title: string;
  name: string;
  token?: string;
  founder?: boolean;
  /** The recoverable original is kept in storage but hidden from the village picker. */
  convertedFrom?: string;
}

export type SavedWorld = { mode: 'solo'; id: string; title: string } | SharedWorld;

function readObject(key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function loadObject(key: string): Record<string, unknown> {
  return readObject(key) ?? {};
}

export function storeObject(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function newWorldId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function soloKey(id: string): string {
  return id === LEGACY_SOLO ? LEGACY_SOLO : `${previewPrefix}deckoland-solo-${id}`;
}

export function sharedLabel(room: string): string {
  return `공유 마을 ${room.slice(0, 6)}`;
}

function storedIdentity(value: Record<string, unknown>): Identity | null {
  const { name, kind, color } = value;
  return typeof name === 'string' && name.trim() && typeof kind === 'string' && typeof color === 'string'
    ? { name, kind, color }
    : null;
}

export class WorldLibrary {
  private readonly worlds = new Map<string, SavedWorld>();
  identity = storedIdentity(loadObject(IDENTITY_KEY));

  constructor() {
    const legacy = loadObject(LEGACY_SOLO);
    if (!this.identity) this.identity = storedIdentity({ kind: 'red', color: '', ...legacy });
    if (Object.keys(legacy).length)
      this.worlds.set(LEGACY_SOLO, { mode: 'solo', id: LEGACY_SOLO, title: '내 첫 마을' });
    for (const [key, token] of Object.entries(loadObject(LEGACY_TOKENS))) {
      const separator = key.indexOf('|');
      if (separator < 0 || typeof token !== 'string' || !TOKEN_PATTERN.test(token)) continue;
      const id = key.slice(0, separator);
      const name = key.slice(separator + 1);
      if (ROOM_PATTERN.test(id) && name)
        this.worlds.set(id, { mode: 'shared', id, name, token, title: sharedLabel(id) });
    }
    this.readSavedWorlds();
  }

  private readSavedWorlds(): Record<string, unknown> | null {
    const stored = readObject(LIBRARY_KEY);
    if (!stored) return null;
    for (const value of Object.values(stored)) {
      if (!value || typeof value !== 'object') continue;
      const world = value as SavedWorld;
      if (typeof world.id !== 'string' || typeof world.title !== 'string') continue;
      if (world.mode === 'solo' && (world.id === LEGACY_SOLO || /^[0-9a-f]{32}$/.test(world.id))) {
        this.worlds.set(world.id, world);
      } else if (
        world.mode === 'shared' &&
        ROOM_PATTERN.test(world.id) &&
        typeof world.name === 'string' &&
        (world.token === undefined || (typeof world.token === 'string' && TOKEN_PATTERN.test(world.token)))
      ) {
        this.worlds.set(world.id, world);
      }
    }
    return stored;
  }

  entries(): SavedWorld[] {
    this.readSavedWorlds();
    const entries = [...this.worlds.values()];
    const converted = new Set(
      entries.flatMap((entry) =>
        entry.mode === 'shared' && entry.token && entry.convertedFrom ? [entry.convertedFrom] : [],
      ),
    );
    return entries.filter((entry) => entry.mode === 'shared' || !converted.has(entry.id)).reverse();
  }

  shared(id: string): SharedWorld | undefined {
    const entry = this.worlds.get(id);
    return entry?.mode === 'shared' ? entry : undefined;
  }

  rememberIdentity(identity: Identity): void {
    this.identity = identity;
    storeObject(IDENTITY_KEY, identity);
  }

  rememberConversion(source: string, world: SharedWorld & { token: string }): boolean {
    return this.remember({ ...world, convertedFrom: source });
  }

  remember(world: SavedWorld): boolean {
    // Keep other tabs' changes and unfamiliar entries. Never replace an unreadable index.
    const stored = this.readSavedWorlds();
    if (!stored) return false;
    const previous = this.shared(world.id);
    const next =
      world.mode === 'shared' && previous?.convertedFrom
        ? { ...world, convertedFrom: previous.convertedFrom, token: world.token ?? previous.token }
        : world;
    delete stored[world.id];
    stored[world.id] = next;
    if (!storeObject(LIBRARY_KEY, stored)) return false;
    this.worlds.delete(world.id);
    this.worlds.set(world.id, next);
    return true;
  }
}
