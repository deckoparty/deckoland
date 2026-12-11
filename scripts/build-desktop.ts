// A separate local-only copy of the offline world; never written to dist/ or dist-ios/.
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildClient } from './build';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist-desktop');
const assets = await buildClient({ target: 'solo' });
const landing =
  '<section aria-label="온라인 마을" class="desktop-online"><a class="hudbtn" href="https://land.decko.party/">온라인 마을 · 브라우저에서 열기</a><p>함께하는 마을과 Google 로그인은 브라우저에서 이용해요. 이 앱의 혼자 마을은 이 기기에 따로 저장돼요.</p></section>';

await rm(dist, { recursive: true, force: true });
for (const artifact of assets.outputs) {
  const relative = path.normalize(artifact.path);
  if (path.isAbsolute(relative) || relative.startsWith('..'))
    throw new Error(`Unexpected bundle path: ${artifact.path}`);
  const output = path.join(dist, relative);
  await mkdir(path.dirname(output), { recursive: true });
  if (relative === 'index.html') {
    const page = await artifact.text();
    const anchor = '<div id="arrival-library" class="world-library">';
    if (!page.includes(anchor)) throw new Error('Desktop online entry slot is missing');
    await writeFile(
      output,
      page
        .replace(anchor, `${anchor}${landing}`)
        .replace('</head>', '<link rel="stylesheet" href="./desktop.css" /></head>'),
    );
  } else {
    await writeFile(output, new Uint8Array(await artifact.arrayBuffer()));
  }
}
for (const item of ['desktop.css', 'pet.html', 'pet.css', 'pet.js', 'roam.html'])
  await copyFile(path.join(root, 'desktop', item), path.join(dist, item));
for (const item of ['walk.html', 'walk.js'])
  await copyFile(path.join(root, 'desktop/web', item), path.join(dist, item));
await copyFile(path.join(root, 'src/client/assets/decko.webp'), path.join(dist, 'pet-decko.webp'));
await mkdir(path.join(dist, 'licenses'), { recursive: true });
for (const license of ['phaser.txt', 'zod.txt', 'simplewebauthn.txt'])
  await copyFile(path.join(root, 'licenses', license), path.join(dist, 'licenses', license));
console.log('dist-desktop/: bundled offline game and desktop companion');
