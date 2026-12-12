#!/usr/bin/env bun
import { spawn } from 'node:child_process';
// Local shared-space development: bundles the client into dist/ (rebuilt on change) and
// runs Wrangler's local workerd with Durable Objects persisted under .wrangler/village-dev.
import { watch } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildClient, WEB_OUTDIR } from './build';

const root = fileURLToPath(new URL('..', import.meta.url));
const arg = (flag: string) => {
  const i = process.argv.indexOf(flag);
  return i < 0 ? undefined : process.argv[i + 1];
};
const port = arg('--port') ?? process.env.PORT ?? '8787';
const host = arg('--host') ?? '127.0.0.1';

// Only the dedicated local account suite enables OAuth discovery. No developer credentials are needed.
const fixtureVars: string[] = [];
if (process.argv.includes('--account-fixture')) {
  const key = process.env.DECKO_TEST_ACCOUNT_KEY;
  if (host !== '127.0.0.1' || !key || key.length < 32) throw new Error('Expected a loopback account fixture');
  fixtureVars.push(
    '--var',
    'GOOGLE_CLIENT_ID:fixture.apps.googleusercontent.com',
    '--var',
    'GOOGLE_CLIENT_SECRET:fixture',
    '--var',
    `ACCOUNT_SESSION_KEY:${key}`,
  );
}

async function build(): Promise<void> {
  await buildClient({ target: 'web', minify: false });
  console.log(`[dev] client rebuilt → ${path.relative(root, WEB_OUTDIR)}/`);
}

// Never announce a ready server backed by a stale dist/ if the initial bundle fails.
await build();

let building = false;
let dirty = false;
let timer: ReturnType<typeof setTimeout> | undefined;
async function rebuild(): Promise<void> {
  dirty = true;
  if (building) return;
  building = true;
  while (dirty) {
    dirty = false;
    await build().catch((error: Error) => console.error(`[dev] build failed: ${error.message}`));
  }
  building = false;
}

// Wrangler is a Node CLI; run it with node rather than under Bun's runtime.
const wrangler = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const worker = spawn(
  'node',
  [
    wrangler,
    'dev',
    '--local',
    '--infer-origin-from-routes=false',
    '--ip',
    host,
    '--port',
    port,
    '--inspector-port',
    process.env.DECKO_INSPECTOR_PORT ?? '9234',
    '--persist-to',
    process.env.DECKO_DO_LOCAL_DIR ?? '.wrangler/village-dev',
    ...fixtureVars,
  ],
  {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: 'false',
      XDG_CONFIG_HOME: process.env.DECKO_WRANGLER_CONFIG_DIR ?? path.join(tmpdir(), 'decko-wrangler-config'),
    },
  },
);
const watcher = watch(root, { recursive: true }, (_event, filename) => {
  if (!filename || !/^(src[\\/](client|shared)|maps)[\\/]/.test(filename) || filename.includes('node_modules')) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void rebuild(), 150);
});
console.log('[dev] watching src/client, src/shared, maps — the browser reload is manual');

// Wrangler owns Ctrl-C in practice; either way, when it exits this process exits with it
// (closing the watcher first, since an open fs.watch handle would otherwise keep Bun alive).
let exiting = false;
function shutdown(code: number): void {
  if (exiting) return;
  exiting = true;
  watcher.close();
  if (timer) clearTimeout(timer);
  process.exit(code);
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    worker.kill(signal);
    shutdown(130);
  });
}
worker.on('exit', (code) => shutdown(code ?? 0));
