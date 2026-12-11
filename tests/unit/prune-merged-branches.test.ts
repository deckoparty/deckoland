import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Branch, deleteBranchArgs, mergedBranchCandidates, type Pull } from '../../scripts/prune-merged-branches';

const sha = 'a'.repeat(40);
const newer = 'b'.repeat(40);
const merge = 'c'.repeat(40);
const own = { full_name: 'deckoparty/deckoland' };
const fork = { full_name: 'someone/deckoland' };
const base = { ref: 'main', sha: newer, repo: own };
const branch: Branch = { name: 'work/feature', protected: false, commit: { sha } };
const done: Pull = {
  number: 1,
  base,
  head: { ref: branch.name, sha, repo: own },
  merged_at: '2026-12-11',
  merge_commit_sha: merge,
};

test('only the same repository’s exact head of a PR merged into main qualifies, even after squash', () => {
  expect(mergedBranchCandidates([branch], [], [done])).toEqual([{ name: branch.name, sha, merge, pr: 1 }]);
  expect(mergedBranchCandidates([{ ...branch, commit: { sha: newer } }], [], [done])).toEqual([]);
  expect(mergedBranchCandidates([{ ...branch, protected: true }], [], [done])).toEqual([]);
  expect(mergedBranchCandidates([branch], [], [{ ...done, head: { ...done.head, repo: fork } }])).toEqual([]);
  expect(mergedBranchCandidates([branch], [], [{ ...done, base: { ...base, ref: 'stack' } }])).toEqual([]);
  expect(mergedBranchCandidates([branch], [], [])).toEqual([]);
});

test('protects branches in use as a head or base and branch names reused by a later unmerged PR', () => {
  const open = { ...done, number: 2, merged_at: null, merge_commit_sha: null };
  expect(mergedBranchCandidates([branch], [open], [done])).toEqual([]);
  expect(mergedBranchCandidates([branch], [], [open, done])).toEqual([]);
  const stacked = { ...open, base: { ...base, ref: branch.name }, head: { ...open.head, ref: 'stack' } };
  expect(mergedBranchCandidates([branch], [stacked], [done])).toEqual([]);
  expect(mergedBranchCandidates([branch], [{ ...open, head: { ...open.head, repo: fork } }], [done])).toHaveLength(1);
});

test('Git refuses to delete a branch pushed after inspection', () => {
  const root = mkdtempSync(join(tmpdir(), 'deckoland-prune-'));
  try {
    const remote = join(root, 'remote.git');
    const git = (...args: string[]) => Bun.spawnSync(['git', ...args], { cwd: root });
    const ok = (...args: string[]) => {
      const result = git(...args);
      if (result.exitCode) throw new Error(result.stderr.toString());
      return result.stdout.toString().trim();
    };
    ok('init', '--bare', remote);
    ok('init', '--initial-branch=main');
    ok('remote', 'add', 'origin', remote);
    const commit = (message: string) =>
      ok(
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '--allow-empty',
        '-m',
        message,
      );
    commit('first');
    const inspected = ok('rev-parse', 'HEAD');
    ok('push', 'origin', 'HEAD:refs/heads/work');
    commit('new work');
    const live = ok('rev-parse', 'HEAD');
    ok('push', 'origin', 'HEAD:refs/heads/work');
    const remove = (expected: string) => git(...deleteBranchArgs('work', expected).slice(1));
    expect(remove(inspected).exitCode).not.toBe(0);
    expect(ok('ls-remote', '--heads', 'origin', 'work')).toBe(`${live}\trefs/heads/work`);
    expect(remove(live).exitCode).toBe(0);
    expect(ok('ls-remote', '--heads', 'origin', 'work')).toBe('');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
