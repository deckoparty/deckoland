import { expect, test } from 'bun:test';
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const source = 'a'.repeat(40);
const baseline = 'b'.repeat(40);
const installer = 'Deckoland_1.0.4_x64-setup.exe';

function exercise(interruption: 'draft' | 'tag' | 'upload' | 'promote' | 'foreign' | 'tampered' | 'newer') {
  const dir = mkdtempSync(join(tmpdir(), 'downloads-retry-'));
  const assets = join(dir, 'assets');
  const stateFile = join(dir, 'state');
  try {
    Bun.spawnSync(['mkdir', '-p', assets]);
    copyFileSync('scripts/publish-desktop-download.sh', join(dir, 'publish-desktop-download.sh'));
    writeFileSync(join(assets, installer), 'unsigned installer');
    writeFileSync(
      join(assets, 'BUILD-INFO.json'),
      JSON.stringify({
        sourceSha: source,
        sourceVersion: '1.0.1',
        desktopVersion: '1.0.4',
        baseTag: 'v1.0.3',
        baseSha: baseline,
        buildRunId: '456',
        ciRunId: '123',
        ciAttempt: '1',
        windows: {
          filename: installer,
          sha256: new Bun.CryptoHasher('sha256').update('unsigned installer').digest('hex'),
          authenticode: 'NotSigned',
        },
      }),
    );
    writeFileSync(
      join(dir, 'plan-desktop-download.sh'),
      '#!/bin/bash\nif [[ "$NEWER" != yes ]]; then printf "%s\\n" "$MOCK_PLAN"; fi\n',
    );
    chmodSync(join(dir, 'plan-desktop-download.sh'), 0o755);
    const fake = `#!/usr/bin/env bun
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
const path = process.env.MOCK_STATE;
const state = existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) : {tag:false,uploads:0,publishes:0};
const a = process.argv.slice(2);
const endpoint = a.find(x=>x.startsWith('repos/')||x.startsWith('https://uploads.'));
const save=()=>writeFileSync(path,JSON.stringify(state));
const bad=(phase)=>process.env.INTERRUPT===phase;
const field=(name)=>a.find(x=>x.startsWith(name+'='))?.slice(name.length+1);
if (a[0]==='tag') { if(state.tag) console.log('v1.0.4'); }
else if (endpoint.endsWith('/releases') && a.includes('POST')) {
 if (state.draft) process.exit(31);
 state.draft={id:42,draft:true,prerelease:false,author:{login:'github-actions[bot]'},tag_name:field('tag_name'),target_commitish:field('target_commitish'),body:readFileSync(field('body').slice(1),'utf8'),assets:[]};
 save(); if(bad('draft')) process.exit(30); console.log('42');
} else if(endpoint.endsWith('/releases/42') && a.includes('PATCH')) {
 if(bad('promote')) process.exit(32);
 state.draft.draft=false; state.publishes++; save();
} else if(endpoint.endsWith('/releases/42')) { console.log(JSON.stringify(state.draft)); }
else if(endpoint.includes('/assets?name=')) {
 if(bad('upload') && state.uploads===1) process.exit(33);
 const name=endpoint.split('=')[1];
 if(state.draft.assets.some(x=>x.name===name)) process.exit(34);
 const file=readFileSync(a[a.indexOf('--input')+1]);
 state.draft.assets.push({name,size:file.length,digest:'sha256:'+new Bun.CryptoHasher('sha256').update(file).digest('hex'),state:'uploaded'});
 state.uploads++; save();
} else if(endpoint.endsWith('/git/refs')) {
 state.tag=true; save(); if(bad('tag')) process.exit(35);
} else if(endpoint.includes('/commits/refs')) { if(!state.tag) process.exit(36); console.log(process.env.DOWNLOAD_SHA); }
else process.exit(37);
`;
    for (const name of ['gh', 'git']) {
      writeFileSync(join(dir, name), fake);
      chmodSync(join(dir, name), 0o755);
    }
    const mock = {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      MOCK_STATE: stateFile,
      GITHUB_REPOSITORY: 'deckoparty/deckoland',
      DOWNLOAD_SHA: source,
      DOWNLOAD_VERSION: '1.0.4',
      DOWNLOAD_SOURCE_VERSION: '1.0.1',
      DOWNLOAD_BASE_TAG: 'v1.0.3',
      DOWNLOAD_BASE_SHA: baseline,
      DOWNLOAD_BUILD_RUN: '456',
      DOWNLOAD_CI_RUN: '123',
      DOWNLOAD_CI_ATTEMPT: '1',
      MOCK_PLAN: JSON.stringify({
        sha: source,
        version: '1.0.4',
        source: '1.0.1',
        base: 'v1.0.3',
        base_sha: baseline,
        ci_run: '123',
        ci_attempt: '1',
      }),
    };
    const run = (extra: Record<string, string>) =>
      Bun.spawnSync(['bash', join(dir, 'publish-desktop-download.sh'), assets], { env: { ...mock, ...extra } });
    const phase = ['foreign', 'tampered', 'newer'].includes(interruption) ? 'upload' : interruption;
    const first = run({ INTERRUPT: phase });
    expect(first.exitCode).not.toBe(0);
    const pending = JSON.parse(readFileSync(stateFile, 'utf8'));
    expect(pending.draft.draft).toBe(true);
    if (interruption === 'foreign') {
      pending.draft.author.login = 'another-actor';
      writeFileSync(stateFile, JSON.stringify(pending));
    }
    if (interruption === 'tampered') {
      pending.draft.assets[0].digest = `sha256:${'0'.repeat(64)}`;
      writeFileSync(stateFile, JSON.stringify(pending));
    }
    rmSync(join(assets, 'SHA256SUMS.txt'));
    const retried = run({ DOWNLOAD_RECOVER_ID: '42', ...(interruption === 'newer' ? { NEWER: 'yes' } : {}) });
    const result = JSON.parse(readFileSync(stateFile, 'utf8'));
    if (['foreign', 'tampered', 'newer'].includes(interruption)) {
      expect(retried.exitCode).not.toBe(0);
      expect(result.uploads).toBe(1);
      expect(result.publishes).toBe(0);
    } else {
      expect({ code: retried.exitCode, stderr: retried.stderr.toString() }).toEqual({ code: 0, stderr: '' });
      expect(result.uploads).toBe(3);
      expect(result.publishes).toBe(1);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('restores the same draft and original digests after a dropped tag response', () => exercise('tag'));
test('retries only missing assets after a partial upload', () => exercise('upload'));
test('rechecks hashes and can resume after an interrupted promotion', () => exercise('promote'));
test('never mutates a foreign draft', () => exercise('foreign'));
test('an old private draft cannot promote after the public baseline advances', () => exercise('newer'));

test('reuses the same owned draft after a dropped create response', () => exercise('draft'));
test('never overwrites a pre-existing mismatched asset', () => exercise('tampered'));
