// package.json is the marketing version source; fail when another installer disagrees.
const packageJson = await Bun.file('package.json').json();
const packageVersion = packageJson.version;
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const cargo = await Bun.file('src-tauri/Cargo.toml').text();
const lock = await Bun.file('src-tauri/Cargo.lock').text();
const tauri = await Bun.file('src-tauri/tauri.conf.json').json();
const xcode = await Bun.file('ios/App/App.xcodeproj/project.pbxproj').text();
const iosVersions = [...xcode.matchAll(/^\s*MARKETING_VERSION = ([^;]+);/gm)].map((match) => match[1]);
const iosBuilds = [...xcode.matchAll(/^\s*CURRENT_PROJECT_VERSION = ([^;]+);/gm)].map((match) => match[1]);
const cargoVersion = cargo.match(/^version = "([^"]+)"/m)?.[1];
const lockVersion = lock.match(/^name = "deckoland"\nversion = "([^"]+)"/m)?.[1];
const tag = process.argv[2];

if (
  typeof packageVersion !== 'string' ||
  !stable.test(packageVersion) ||
  cargoVersion !== packageVersion ||
  lockVersion !== packageVersion ||
  tauri.version !== '../package.json' ||
  iosVersions.length < 2 ||
  iosVersions.some((value) => value !== packageVersion) ||
  iosBuilds.length !== iosVersions.length ||
  !/^[1-9]\d*$/.test(iosBuilds[0] ?? '') ||
  iosBuilds.some((value) => value !== iosBuilds[0]) ||
  (tag !== undefined && tag !== `desktop-v${packageVersion}`)
) {
  throw new Error('Package, Cargo, Tauri, iOS and the desktop tag must agree on the stable version.');
}

console.log(packageVersion);

export {};
