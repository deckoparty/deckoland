import { afterEach, beforeEach, expect, test } from 'bun:test';
import { readSolo } from '../../src/client/solo-save';
import { LEGACY_SOLO, soloKey, WorldLibrary } from '../../src/client/world-library';

const id = '1'.repeat(32);
const key = soloKey(id);
const index = 'deckoland-worlds';
const name = '소라';
const title = '여울';
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const storage = new Map<string, string>();
let blocked = '';

beforeEach(() => {
  storage.clear();
  blocked = '';
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem(key: string, value: string) {
        if (key === blocked) throw new DOMException('full', 'QuotaExceededError');
        storage.set(key, value);
      },
    },
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

test('unavailable, malformed or newer data cannot be mistaken for a new village', () => {
  expect(readSolo(id, 'resume')).toBeNull();
  for (const damaged of [
    '{',
    'null',
    '{}',
    '[]',
    { name, coins: '25' },
    { name, ground: { cells: 'broken' } },
    { name, pocket: { seeds: -1 } },
    { name, map: { version: 999, seed: id } },
  ]) {
    const raw = typeof damaged === 'string' ? damaged : JSON.stringify(damaged);
    storage.set(key, raw);
    expect(readSolo(id, 'resume')).toBeNull();
    expect(readSolo(id, 'create')).toBeNull();
    expect(storage.get(key)).toBe(raw);
  }
});

test('pre-map solo profiles still reach the original migration with plots, wallet and legacy timer', () => {
  const old = { name, plots: [0, 100], coins: 17, start: 500, paid: 2 };
  storage.set(LEGACY_SOLO, JSON.stringify(old));
  expect(readSolo(LEGACY_SOLO, 'resume')?.data).toEqual(old);
  expect(new WorldLibrary().entries()[0]?.id).toBe(LEGACY_SOLO);
});

test('profile and index failures retry independently without publishing a missing save', () => {
  const library = new WorldLibrary();
  const slot = readSolo(id, 'create')!;
  blocked = key;
  expect(slot.save({ name }, title, library)).toContain('저장하지 못했어요');
  expect(library.entries()).toEqual([]);
  expect(storage.has(index)).toBe(false);
  blocked = index;
  expect(slot.save({ name }, title, library)).toContain('월드 목록');
  expect(library.entries()).toEqual([]);
  expect(storage.get(key)).toBe(JSON.stringify({ name }));
  blocked = '';
  expect(slot.save({ name, coins: 5 }, title, library)).toBe('');
  expect(new WorldLibrary().entries()).toEqual([{ id, title, mode: 'solo' }]);
  expect(readSolo(id, 'resume')?.data.coins).toBe(5);
});

test('a stale window cannot replace a changed or removed save', () => {
  const library = new WorldLibrary();
  const first = readSolo(id, 'create')!;
  first.save({ name, coins: 15 }, title, library);
  const second = readSolo(id, 'resume')!;
  expect(first.save({ name, coins: 17 }, title, library)).toBe('');
  expect(second.save({ name, coins: 3 }, title, library)).toContain('덮어쓰지');
  expect(readSolo(id, 'resume')?.data.coins).toBe(17);
  storage.delete(key);
  expect(first.save({ name, coins: 20 }, title, library)).toContain('덮어쓰지');
  expect(storage.has(key)).toBe(false);
});

test('only a recoverable conversion hides the original, and later visits keep that recovery token', () => {
  const library = new WorldLibrary();
  const slot = readSolo(id, 'create')!;
  expect(slot.save({ name, coins: 12 }, title, library)).toBe('');
  const original = storage.get(key);
  const room = { mode: 'shared' as const, name, title, id: '2'.repeat(32) };
  const token = crypto.randomUUID();
  blocked = index;
  expect(library.rememberConversion(id, { ...room, token })).toBe(false);
  expect(library.entries()).toEqual([{ mode: 'solo', id, title }]);
  blocked = '';
  expect(library.rememberConversion(id, { ...room, token })).toBe(true);
  expect(new WorldLibrary().remember(room)).toBe(true);
  expect(new WorldLibrary().entries()).toEqual([{ ...room, token, convertedFrom: id }]);
  expect(storage.get(key)).toBe(original);
});

test('preserve unreadable indexes, unknown rows and the last successful title on failure', () => {
  const library = new WorldLibrary();
  const row = { mode: 'solo' as const, id, title };
  storage.set(index, '{');
  expect(library.remember(row)).toBe(false);
  expect(storage.get(index)).toBe('{');
  storage.set(index, JSON.stringify({ other: { mode: 'future' } }));
  expect(library.remember(row)).toBe(true);
  expect(JSON.parse(storage.get(index)!)).toEqual({ other: { mode: 'future' }, [id]: row });
  blocked = index;
  expect(library.remember({ ...row, title: '새 이름' })).toBe(false);
  expect(library.entries()).toEqual([row]);
});
