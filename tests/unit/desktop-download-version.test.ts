import { expect, test } from 'bun:test';
import { planDesktopVersion, type ReleaseRecord, stampCargo } from '../../scripts/desktop-download-version';

const published = (tag_name: string): ReleaseRecord => ({ tag_name, draft: false, prerelease: false, assets: [] });

test('only a desktop-only next patch is allocated above source and public/reserved tags', () => {
  const base = [published('v1.0.2'), { ...published('v0.5.0'), prerelease: true }];
  expect(planDesktopVersion('1.0.2', ['v1.0.2', 'v2.0.0-beta.1'], base)).toEqual({
    source: '1.0.2',
    baseTag: 'v1.0.2',
    version: '1.0.3',
  });
  expect(planDesktopVersion('2.0.4', ['v1.0.9'], base).version).toBe('2.0.5');
  expect(planDesktopVersion('1.0.2', ['v1.0.10'], base).version).toBe('1.0.11');
  expect(planDesktopVersion('1.0.2', [], [...base, { ...published('v1.0.30'), draft: true }]).version).toBe('1.0.31');
});

test('manual downloads refuse an existing update feed, unclear labels or an absent released baseline', () => {
  const updater = { ...published('v1.0.2'), assets: [{ name: 'latest.json' }] };
  expect(() => planDesktopVersion('1.0.2', [], [updater])).toThrow('updater feed');
  expect(() => planDesktopVersion('1.0.2', [], [{ ...updater, draft: true }])).toThrow('updater feed');
  expect(() => planDesktopVersion('1.0.2', [], [published('Desktop-1.0.2')])).toThrow('Unknown');
  expect(() => planDesktopVersion('1.0.2', [], [])).toThrow('No prior');
  expect(() => planDesktopVersion('1.00.2', [], [published('v1.0.2')])).toThrow('canonical');
});

test('stamp rewrites just the root Cargo version and lock entry and rejects a mixed baseline', async () => {
  const cargo = await Bun.file('src-tauri/Cargo.toml').text();
  const lock = await Bun.file('src-tauri/Cargo.lock').text();
  const pkg = await Bun.file('package.json').json();
  const target = '99.0.1';
  const stamped = stampCargo(cargo, lock, pkg.version, target);
  expect(stamped.cargo).toContain(`version = "${target}"`);
  expect(stamped.lock).toContain(`name = "deckoland"\nversion = "${target}"`);
  expect(stampCargo(stamped.cargo, stamped.lock, target, pkg.version)).toEqual({ cargo, lock });
  expect(() => stampCargo(stamped.cargo, lock, pkg.version, target)).toThrow('disagree');
});

test('stamping handles the Windows CRLF checkout without rewriting line endings', async () => {
  const cargo = (await Bun.file('src-tauri/Cargo.toml').text()).replaceAll(/\r?\n/g, '\r\n');
  const lock = (await Bun.file('src-tauri/Cargo.lock').text()).replaceAll(/\r?\n/g, '\r\n');
  const { version } = await Bun.file('package.json').json();
  const stamped = stampCargo(cargo, lock, version, '99.0.1');
  expect(stamped.cargo).toContain('version = "99.0.1"\r\n');
  expect(stamped.lock).toContain('name = "deckoland"\r\nversion = "99.0.1"');
  expect(stampCargo(stamped.cargo, stamped.lock, '99.0.1', version)).toEqual({ cargo, lock });
});
