import { appendFileSync } from 'node:fs';

const repo = 'deckoparty/deckoland';
type Side = { ref: string; sha: string; repo: { full_name: string } | null };
export type Pull = {
  number: number;
  base: Side;
  head: Side;
  merged_at: string | null;
  merge_commit_sha: string | null;
};
export type Branch = { name: string; protected: boolean; commit: { sha: string } };
const sameRepo = (side: Side) => side.repo?.full_name.toLowerCase() === repo;
const shaPattern = /^[0-9a-f]{40}$/;

export function mergedBranchCandidates(branches: Branch[], open: Pull[], closed: Pull[]) {
  const inUse = new Set(open.flatMap(({ head, base }) => [head, base].filter(sameRepo).map(({ ref }) => ref)));
  const lastClosed = new Map<string, Pull>();
  for (const pr of closed) {
    if (sameRepo(pr.head) && pr.number > (lastClosed.get(pr.head.ref)?.number ?? 0)) lastClosed.set(pr.head.ref, pr);
  }
  return branches.flatMap((branch) => {
    const pr = lastClosed.get(branch.name);
    if (
      branch.name === 'main' ||
      branch.name.startsWith('gh-readonly-queue/') ||
      branch.protected ||
      inUse.has(branch.name) ||
      !pr?.merged_at ||
      pr.base.ref !== 'main' ||
      !sameRepo(pr.base) ||
      !pr.merge_commit_sha ||
      !shaPattern.test(pr.merge_commit_sha) ||
      !shaPattern.test(pr.head.sha) ||
      branch.commit.sha !== pr.head.sha
    )
      return [];
    return [{ name: branch.name, sha: pr.head.sha, merge: pr.merge_commit_sha, pr: pr.number }];
  });
}

export function deleteBranchArgs(name: string, sha: string) {
  const ref = `refs/heads/${name}`;
  return ['git', 'push', `--force-with-lease=${ref}:${sha}`, 'origin', `:${ref}`];
}

function cmd(args: string[]) {
  const result = Bun.spawnSync(args, { stderr: 'inherit' });
  if (result.exitCode !== 0) throw new Error(`${args[0]} ${args[1]} failed (${result.exitCode})`);
  return result.stdout.toString().trim();
}

function api<T>(endpoint: string): T[] {
  return (JSON.parse(cmd(['gh', 'api', '--paginate', '--slurp', `repos/${repo}/${endpoint}`])) as T[][]).flat();
}

function main() {
  const args = Bun.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--apply'))
    throw new Error('Usage: bun scripts/prune-merged-branches.ts [--apply]');
  const apply = args[0] === '--apply';
  const allowed = [`https://github.com/${repo}`, `https://github.com/${repo}.git`, `git@github.com:${repo}.git`];
  for (const flags of [[], ['--push']]) {
    if (!allowed.includes(cmd(['git', 'remote', 'get-url', ...flags, 'origin']))) throw new Error('Unexpected origin.');
  }
  cmd(['git', 'fetch', '--no-tags', 'origin', 'refs/heads/main']);
  const mainSha = cmd(['git', 'rev-parse', 'FETCH_HEAD']);
  const closed = api<Pull>('pulls?state=closed&per_page=100');
  const branches = api<Branch>('branches?per_page=100');
  const open = api<Pull>('pulls?state=open&per_page=100');
  const candidates = mergedBranchCandidates(branches, open, closed).filter(({ merge }) => {
    const status = Bun.spawnSync(['git', 'merge-base', '--is-ancestor', merge, mainSha], {
      stderr: 'inherit',
    }).exitCode;
    if (status > 1) throw new Error(`Could not verify merge commit ${merge}; no branches removed.`);
    return status === 0;
  });
  const counts = { scanned: branches.length, eligible: candidates.length, deleted: 0, rejected: 0 };
  for (const { name, sha, pr } of candidates) {
    cmd(['git', 'check-ref-format', `refs/heads/${name}`]);
    console.log(`${apply ? 'Deleting' : 'Would delete'} ${JSON.stringify(name)} at ${sha} (merged PR #${pr})`);
    if (!apply) continue;
    // Server-side lease: a push between the API snapshot and deletion preserves the new head.
    const result = Bun.spawnSync(deleteBranchArgs(name, sha), { stdout: 'inherit', stderr: 'inherit' });
    if (result.exitCode === 0) counts.deleted++;
    else counts.rejected++;
  }
  const summary = `Merged branch cleanup (${apply ? 'apply' : 'dry run'}): ${counts.scanned} scanned, ${counts.eligible} eligible, ${counts.deleted} removed, ${counts.rejected} refused.`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  if (counts.rejected) throw new Error('Some deletions were refused; check Git output before retrying.');
}

if (import.meta.main) main();
