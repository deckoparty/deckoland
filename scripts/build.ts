#!/usr/bin/env bun
// Builds two outputs from the same sources:
//   dist/                      static assets served by the Worker (hashed, images as files)
//   덱코랜드 - 플레이.html      one file for offline solo play (scripts, styles and images inlined)
import { copyFile, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const versionOf = async (name: string) =>
  JSON.parse(await Bun.file(path.join(root, 'node_modules', name, 'package.json')).text()).version as string;
const [phaserVersion, zodVersion] = await Promise.all([versionOf('phaser'), versionOf('zod')]);
const args = new Set(process.argv.slice(2));
const sourcemaps = args.has('--sourcemap');
const simulatorPort = process.env.DECKO_IOS_TEST_PORT;
if (simulatorPort && (!/^\d{4,5}$/.test(simulatorPort) || Number(simulatorPort) > 65535))
  throw new Error('DECKO_IOS_TEST_PORT must be a loopback port');

// `--solo` only refreshes the offline file, leaving dist/ alone (used by the e2e setup while the dev server runs).
export const SOLO_FILE = '덱코랜드 - 플레이.html';
export const WEB_OUTDIR = path.join(root, 'dist');
const IOS_OUTDIR = path.join(root, 'dist-ios');

interface BuildOptions {
  iosSolo?: boolean;
  target: 'web' | 'solo' | 'ios';
  gridPreview?: boolean;
  minify?: boolean;
  sourcemap?: boolean;
}

/** Bundles the client for one target. */
export async function buildClient({
  target,
  minify = true,
  sourcemap = false,
  gridPreview = false,
  iosSolo = false,
}: BuildOptions): Promise<BuildOutput> {
  if (iosSolo && (target !== 'ios' || simulatorPort)) throw new Error('External iOS build must be offline');
  const result = await Bun.build({
    entrypoints: [path.join(root, 'src/client/index.html')],
    outdir: target === 'ios' ? IOS_OUTDIR : target === 'web' ? WEB_OUTDIR : undefined,
    target: 'browser',
    minify,
    sourcemap: sourcemap ? 'linked' : 'none',
    define: {
      __BUILD_TARGET__: JSON.stringify(iosSolo ? 'solo' : target),
      __IOS_SOLO__: JSON.stringify(iosSolo),
      __IOS_TEST_PORT__: JSON.stringify(target === 'ios' ? (simulatorPort ?? '') : ''),
      __GRID_PREVIEW__: JSON.stringify(gridPreview && target === 'solo'),
      __UPGRADE_SAVED_ISLANDS__: JSON.stringify(process.env.DECKO_KEEP_LEGACY_CLIENT !== '1'),
    },
    loader: { '.webp': 'file', '.json': 'json' },
    naming: { asset: 'assets/[name]-[hash].[ext]', chunk: '[name]-[hash].[ext]', entry: '[name].[ext]' },
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error(`${target} build failed`);
  }
  if (iosSolo) {
    const html = path.join(IOS_OUTDIR, 'index.html');
    const source = await Bun.file(html).text();
    if (!source.includes('<head>')) throw new Error('Missing external build CSP insertion point');
    await writeFile(
      html,
      source.replace(
        '<head>',
        '<head>\n    <meta name="deckoland-distribution" content="solo-external"/>\n    <meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; form-action \'none\'; base-uri \'none\'; object-src \'none\'"/>',
      ),
    );
  }
  return result;
}

export interface BuildOutput {
  success: boolean;
  outputs: BuildArtifact[];
}

export interface BuildArtifact {
  kind: string;
  path: string;
  size: number;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Inlines the bundled script, stylesheet and image files into the HTML page. */
export async function assembleSingleFile(outputs: BuildArtifact[]): Promise<string> {
  const page = outputs.find((o) => o.kind === 'entry-point' && o.path.endsWith('.html'));
  const script = outputs.find((o) => o.kind === 'entry-point' && o.path.endsWith('.js'));
  const style = outputs.find((o) => o.kind === 'asset' && o.path.endsWith('.css'));
  if (!page || !script) throw new Error('Bun did not emit the expected HTML entry and script');

  // Bun's `file` loader leaves "./name-hash.webp" references behind; swap each for a data URL.
  let js = await script.text();
  for (const asset of outputs.filter((o) => o.kind === 'asset' && /\.(webp|png|jpe?g|gif|svg)$/.test(o.path))) {
    const name = path.basename(asset.path);
    const mime = name.endsWith('.svg')
      ? 'image/svg+xml'
      : name.endsWith('.png')
        ? 'image/png'
        : name.endsWith('.gif')
          ? 'image/gif'
          : name.endsWith('jpg') || name.endsWith('jpeg')
            ? 'image/jpeg'
            : 'image/webp';
    const dataUrl = `data:${mime};base64,${Buffer.from(await asset.arrayBuffer()).toString('base64')}`;
    // The bundle references "./assets/<name>" (or "./<name>"); replace the whole path, not just the file name.
    const ref = [`./assets/${name}`, `./${name}`].find((candidate) => js.includes(candidate));
    if (!ref) throw new Error(`Bundle does not reference ${name}`);
    js = js.replaceAll(ref, dataUrl);
  }

  let html = await page.text();
  js = js.replaceAll('</script', '<\\/script');
  html = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/, () => `<script type="module">${js}</script>`);
  if (style) {
    const css = await style.text();
    html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`);
  }
  if (/<script[^>]*src=|<link[^>]*stylesheet|\.\/assets\/[\w-]+\.webp/.test(html))
    throw new Error('Single-file build still references external files');
  // The bundled libraries' licenses travel with the file; full texts live in licenses/.
  return html.replace(
    '<!doctype html>',
    `<!doctype html>\n<!-- Deckoland offline build. Bundles Phaser ${phaserVersion} (MIT, © Richard Davey, Phaser Studio Inc.), zod ${zodVersion} (MIT, © Colin McDonnell), and SimpleWebAuthn (MIT, © Matthew Miller); see licenses/. -->`,
  );
}

async function writeSingleFile(): Promise<number> {
  const solo = await buildClient({ target: 'solo' });
  const single = await assembleSingleFile(solo.outputs);
  await writeFile(path.join(root, SOLO_FILE), single);
  return single.length;
}

async function main(): Promise<void> {
  if (args.has('--ios') || args.has('--ios-solo')) {
    await rm(IOS_OUTDIR, { recursive: true, force: true });
    await buildClient({ target: 'ios', iosSolo: args.has('--ios-solo') });
    const licenses = path.join(IOS_OUTDIR, 'licenses');
    await mkdir(licenses, { recursive: true });
    for (const license of ['phaser.txt', 'zod.txt', 'simplewebauthn.txt']) {
      await copyFile(path.join(root, 'licenses', license), path.join(licenses, license));
    }
    console.log('dist-ios/: bundled game for iPhone');
    return;
  }
  if (args.has('--a-grid')) {
    const out = '덱코랜드 - A안 격자 테스트.html';
    const preview = await buildClient({ target: 'solo', gridPreview: true });
    const html = (await assembleSingleFile(preview.outputs))
      .replace('<title>덱코랜드</title>', '<title>덱코랜드 · A안 격자 테스트</title>')
      .replace('id="arrival-title">내 월드', 'id="arrival-title">A안 테스트 섬');
    await writeFile(path.join(root, out), html);
    console.log(out);
    return;
  }
  if (!args.has('--solo')) {
    await rm(WEB_OUTDIR, { recursive: true, force: true });
    const web = await buildClient({ target: 'web', sourcemap: sourcemaps });
    const licenses = path.join(WEB_OUTDIR, 'licenses');
    await mkdir(licenses);
    for (const license of ['phaser.txt', 'zod.txt', 'simplewebauthn.txt']) {
      await copyFile(path.join(root, 'licenses', license), path.join(licenses, license));
    }
    const files = web.outputs.filter((o) => !o.path.endsWith('.map'));
    const total = (await Promise.all(files.map(async (o) => (await stat(o.path)).size))).reduce((a, b) => a + b, 0);
    console.log(`dist/: ${files.length} files, ${(total / 1024).toFixed(0)} KB${sourcemaps ? ' (+ sourcemaps)' : ''}`);
  }
  console.log(`${SOLO_FILE}: ${((await writeSingleFile()) / 1024).toFixed(0)} KB`);
}

if (import.meta.main) await main();
