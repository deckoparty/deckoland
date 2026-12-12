import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function plan(mode: 'draft' | 'published' | 'wrong-id' | 'feed') {
  const dir = mkdtempSync(join(tmpdir(), 'downloads-list-'));
  try {
    // The first list response is stale. Stop after validation, before reading any real repository history.
    const mock = `#!/bin/bash
case "$1:$2" in
  api:*/branches/main) echo '{"protected":true,"commit":{"sha":"current"}}' ;;
  api:--paginate)
    if [[ ! -e "$PROBE/seen" ]]; then touch "$PROBE/seen"; echo '[[]]'; else echo "$REPLY_JSON"; fi ;;
  fetch:*) ;;
  rev-parse:FETCH_HEAD) echo current ;;
  rev-parse:--verify) exit 1 ;;
  tag:-l) ;;
  *) exit 99 ;;
esac`;
    for (const name of ['git', 'gh']) writeFileSync(join(dir, name), mock, { mode: 0o755 });
    writeFileSync(join(dir, 'sleep'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
    writeFileSync(join(dir, 'bun'), '#!/bin/bash\nexit 27\n', { mode: 0o755 });
    const result = Bun.spawnSync(['bash', 'scripts/plan-desktop-download.sh'], {
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        PROBE: dir,
        GITHUB_REPOSITORY: 'deckoparty/deckoland',
        DOWNLOAD_RESERVED_ID: '123',
        DOWNLOAD_RESERVED_TAG: mode === 'published' ? '' : 'v1.0.13',
        DOWNLOAD_RECOVERED_TAG: mode === 'published' ? 'v1.0.13' : '',
        REPLY_JSON: JSON.stringify([
          [
            {
              tag_name: 'v1.0.13',
              draft: mode !== 'published',
              prerelease: false,
              id: mode === 'wrong-id' ? 234 : 123,
              assets: mode === 'feed' ? [{ name: 'latest.json' }] : [],
            },
          ],
        ]),
      },
    });
    return { code: result.exitCode, log: result.stderr.toString() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a stale GitHub list is retried for both draft creation and recovery', () => {
  for (const mode of ['draft', 'published'] as const) {
    const { code, log } = plan(mode);
    expect(log).toContain('Waiting for GitHub');
    expect(code).toBe(27);
  }
});

test('a different draft ID cannot stand in for the owned release', () => {
  const { code, log } = plan('wrong-id');
  expect(code).toBe(1);
  expect(log).toContain('did not confirm');
});

test('the recovered draft must never displace an updater feed', () => {
  const { code, log } = plan('feed');
  expect(code).toBe(1);
  expect(log).toContain('Conflicting draft or updater feed');
});
