// Builds the offline single file so the e2e spec can open it from disk.
// Playwright runs this under Node, so the Bun build runs as a child process.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default async function globalSetup(): Promise<void> {
  for (const mode of ['--solo', '--a-grid'])
    execFileSync('bun', ['scripts/build.ts', mode], { cwd: root, stdio: 'inherit' });
}
