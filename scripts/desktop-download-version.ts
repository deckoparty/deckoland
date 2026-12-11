import { readFile, writeFile } from 'node:fs/promises';

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const tagVersion = (tag: string) => (tag.startsWith('v') && semver.test(tag.slice(1)) ? tag.slice(1) : null);

export type ReleaseRecord = {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string }[];
};

export function compareVersions(a: string, b: string): number {
  const aa = a.split('.');
  const bb = b.split('.');
  for (let i = 0; i < 3; i++) {
    const x = BigInt(aa[i]!);
    const y = BigInt(bb[i]!);
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

export function planDesktopVersion(source: string, tags: readonly string[], releases: readonly ReleaseRecord[]) {
  if (!semver.test(source)) throw new Error('Desktop source version is not canonical X.Y.Z.');
  if (releases.some((release) => release.assets.some(({ name }) => name.toLowerCase() === 'latest.json')))
    throw new Error('An updater feed exists; manual-only downloads must not replace its Latest.');
  const published = releases.filter((r) => !r.draft && !r.prerelease).map((r) => r.tag_name);
  if (published.some((tag) => !tagVersion(tag)))
    throw new Error('Unknown version convention on an existing stable release.');
  const lastReleased = published
    .map((tag) => tagVersion(tag)!)
    .sort(compareVersions)
    .at(-1);
  if (!lastReleased) throw new Error('No prior published desktop version to establish source provenance.');
  const maximum = [source, ...tags.map(tagVersion), ...releases.map((r) => tagVersion(r.tag_name))]
    .filter((v): v is string => !!v)
    .sort(compareVersions)
    .at(-1)!;
  const [major, minor, patch] = maximum.split('.');
  return { source, baseTag: `v${lastReleased}`, version: `${major}.${minor}.${BigInt(patch!) + 1n}` };
}

export function stampCargo(cargo: string, lock: string, source: string, version: string) {
  const pkg = /^(\[package\]\r?\n(?:(?!\[)[^\r\n]+\r?\n)*?version = ")([^"]+)(")/m;
  const locked = /^(\[\[package\]\]\r?\nname = "deckoland"\r?\nversion = ")([^"]+)(")/m;
  if (cargo.match(pkg)?.[2] !== source || lock.match(locked)?.[2] !== source)
    throw new Error('Cannot stamp: source and Cargo metadata disagree.');
  return {
    cargo: cargo.replace(pkg, (_m, before, _old, after) => `${before}${version}${after}`),
    lock: lock.replace(locked, (_m, before, _old, after) => `${before}${version}${after}`),
  };
}

if (import.meta.main) {
  const [operation, first, second, explicitSource] = process.argv.slice(2);
  const packageFile = 'package.json';
  const packageJson = await Bun.file(packageFile).json();
  if (operation === 'plan' && first && second) {
    const tags = (await readFile(first, 'utf8')).split('\n').filter(Boolean);
    const pages = JSON.parse(await readFile(second, 'utf8')) as ReleaseRecord[][];
    console.log(JSON.stringify(planDesktopVersion(explicitSource ?? packageJson.version, tags, pages.flat())));
  } else if (operation === 'stamp' && first && second && semver.test(first) && semver.test(second)) {
    const confFile = 'src-tauri/tauri.conf.json';
    const conf = await Bun.file(confFile).json();
    if (packageJson.version !== first || conf.version !== '../package.json' || compareVersions(second, first) <= 0)
      throw new Error('Unexpected desktop source or non-incrementing release version.');
    const cargoFile = 'src-tauri/Cargo.toml';
    const lockFile = 'src-tauri/Cargo.lock';
    const { cargo, lock } = stampCargo(
      await readFile(cargoFile, 'utf8'),
      await readFile(lockFile, 'utf8'),
      first,
      second,
    );
    await Promise.all([
      writeFile(packageFile, `${JSON.stringify({ ...packageJson, version: second }, null, 2)}\n`),
      writeFile(confFile, `${JSON.stringify({ ...conf, version: second }, null, 2)}\n`),
      writeFile(cargoFile, cargo),
      writeFile(lockFile, lock),
    ]);
  } else {
    throw new Error('Expected plan <tag-list> <release-pages> or stamp <source-version> <desktop-target-version>.');
  }
}
