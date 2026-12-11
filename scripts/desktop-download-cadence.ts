import { readFile } from 'node:fs/promises';

/** History is the actual main first-parent chain, newest first. */
export function unreleasedMain(history: readonly string[], released: string, rollout: string): string[] {
  const after = history.indexOf(released);
  const floor = history.indexOf(rollout);
  if (after < 0 || floor < 0)
    throw new Error('Release or rollout ref is not on the protected main first-parent chain.');
  // Include the rollout merge only when it wasn't already released. Nothing older is announced again.
  return history.slice(0, Math.min(after, floor + 1)).reverse();
}

/** Newest first for coalescing; an in-flight build stays pinned to its proven candidate. */
export function reviewCandidates(history: readonly string[], released: string, rollout: string, pinned?: string) {
  const pending = unreleasedMain(history, released, rollout);
  if (pinned) return pending.includes(pinned) ? [pinned] : [];
  return pending.reverse();
}

export function isMainCi(
  run: {
    head_sha?: string;
    head_branch?: string;
    path?: string;
    event?: string;
    head_repository?: { full_name?: string };
  },
  sha: string,
  repository: string,
) {
  return (
    run.head_sha === sha &&
    run.head_branch === 'main' &&
    run.path === '.github/workflows/ci.yml' &&
    run.head_repository?.full_name === repository &&
    (run.event === 'push' || run.event === 'workflow_dispatch')
  );
}

if (import.meta.main) {
  const [op, file, requested, baseline] = process.argv.slice(2);
  if (!file || !requested || !baseline) throw new Error('Expected an inventory and exact reference inputs.');
  if (op === 'order') {
    const history = (await readFile(file, 'utf8')).split('\n').filter(Boolean);
    console.log(reviewCandidates(history, requested, baseline, process.argv[6]).join('\n'));
  } else if (op === 'ci') {
    const pages = JSON.parse(await readFile(file, 'utf8')) as { workflow_runs: Parameters<typeof isMainCi>[0][] }[];
    const trusted = pages
      .flatMap(({ workflow_runs }) => workflow_runs)
      .filter((run) => isMainCi(run, requested, baseline));
    console.log(JSON.stringify(trusted));
  } else {
    throw new Error('Unsupported cadence operation.');
  }
}
