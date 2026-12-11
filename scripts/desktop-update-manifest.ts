import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const version = process.argv[2];
const directory = process.argv[3];
const releaseDate = process.argv[4];
const key = process.env.DECKOLAND_UPDATER_PUBLIC_KEY;
if (
  !version ||
  !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
  !directory ||
  !releaseDate ||
  !Number.isFinite(Date.parse(releaseDate)) ||
  !key ||
  !/^[\w+/=\r\n]+$/.test(key)
) {
  throw new Error('Manifest generation needs a stable version, source directory, date, and updater public key.');
}

const mac = 'deckoland-macos-universal.app.tar.gz';
const windows = 'deckoland-windows-x64-setup.exe';
const platform = async (artifact: string) => {
  const signature = (await readFile(join(directory, `${artifact}.sig`), 'utf8')).trim();
  if (!/^[\w+/=]+$/.test(signature)) throw new Error(`Malformed signature: ${artifact}`);
  const decoded = Buffer.from(signature, 'base64');
  const signedFields = decoded
    .toString('utf8')
    .split('\n')[2]
    ?.replace(/^trusted comment: /, '')
    .split('\t');
  const signedVersions = signedFields?.filter((field) => field.startsWith('version:'));
  if (signedVersions?.length !== 1 || signedVersions[0] !== `version:${version}`) {
    throw new Error(`Signature does not bind ${artifact} to version ${version}.`);
  }
  const verificationFile = join(directory, `.${artifact}.minisig`);
  await writeFile(verificationFile, decoded);
  try {
    const result = Bun.spawnSync([
      'minisign',
      '-V',
      '-q',
      '-p',
      join(directory, '.updater.pub'),
      '-m',
      join(directory, artifact),
      '-x',
      verificationFile,
    ]);
    if (result.exitCode !== 0) throw new Error(`Signature verification failed: ${artifact}`);
  } finally {
    await Bun.file(verificationFile).delete();
  }
  return {
    signature,
    url: `https://github.com/deckoparty/deckoland/releases/download/desktop-v${version}/${artifact}`,
  };
};

const pubFile = join(directory, '.updater.pub');
await writeFile(pubFile, Buffer.from(key, 'base64'), { flag: 'wx' });
try {
  const darwin = await platform(mac);
  const win = await platform(windows);
  // Do not publish an updater feed missing any supported desktop architecture.
  const latest = {
    version,
    pub_date: new Date(releaseDate).toISOString(),
    platforms: { 'darwin-aarch64': darwin, 'darwin-x86_64': darwin, 'windows-x86_64': win },
  };
  await writeFile(join(directory, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`, { flag: 'wx' });
  const assets = ['deckoland-macos-universal.dmg', mac, `${mac}.sig`, windows, `${windows}.sig`, 'latest.json'];
  const rows = await Promise.all(
    assets.map(
      async (asset) =>
        `${createHash('sha256')
          .update(await readFile(join(directory, asset)))
          .digest('hex')}  ${asset}`,
    ),
  );
  await writeFile(join(directory, 'SHA256SUMS'), `${rows.join('\n')}\n`, { flag: 'wx' });
} finally {
  await Bun.file(pubFile).delete();
}
