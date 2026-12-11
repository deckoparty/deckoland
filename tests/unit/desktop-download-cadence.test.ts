import { expect, test } from 'bun:test';
import { isMainCi, reviewCandidates, unreleasedMain } from '../../scripts/desktop-download-cadence';

test('batch candidates include only unreleased first-parent history at or after workflow rollout', () => {
  const history = ['new-runtime', 'docs-only', 'rollout', 'legacy-unreleased', 'old-release'];
  expect(unreleasedMain(history, 'old-release', 'rollout')).toEqual(['rollout', 'docs-only', 'new-runtime']);
  expect(unreleasedMain(history, 'rollout', 'rollout')).toEqual(['docs-only', 'new-runtime']);
  expect(unreleasedMain(history, 'docs-only', 'rollout')).toEqual(['new-runtime']);
});

test('an older pending worker is incapable of becoming the next candidate after a newer release', () => {
  const history = ['latest', 'newer-release', 'older-build', 'rollout', 'old-release'];
  expect(unreleasedMain(history, 'newer-release', 'rollout')).toEqual(['latest']);
  expect(unreleasedMain(history, 'latest', 'rollout')).toEqual([]);
  expect(() => unreleasedMain(history, 'not-on-main-chain', 'rollout')).toThrow('first-parent');
});

test('close merges coalesce newest first, an in-flight tested ancestor can finish, and published newer blocks older', () => {
  const history = ['new-green', 'docs', 'building', 'rollout', 'old-release'];
  expect(reviewCandidates(history, 'rollout', 'rollout')).toEqual(['new-green', 'docs', 'building']);
  expect(reviewCandidates(history, 'rollout', 'rollout', 'building')).toEqual(['building']);
  expect(reviewCandidates(history, 'new-green', 'rollout', 'building')).toEqual([]);
  expect(reviewCandidates(history, 'rollout', 'rollout', 'off-main')).toEqual([]);
});

test('only an exact CI workflow run from this repository and protected main can prove an ancestor', () => {
  const repository = 'deckoparty/deckoland';
  const valid = {
    head_sha: 'reviewed-source-sha',
    head_branch: 'main',
    head_repository: { full_name: repository },
    event: 'push',
    path: '.github/workflows/ci.yml',
  };
  expect(isMainCi(valid, valid.head_sha, repository)).toBe(true);
  expect(isMainCi({ ...valid, event: 'workflow_dispatch' }, valid.head_sha, repository)).toBe(true);
  expect(isMainCi({ ...valid, head_branch: 'feature/other' }, valid.head_sha, repository)).toBe(false);
  expect(isMainCi({ ...valid, head_repository: { full_name: 'fork/deckoland' } }, valid.head_sha, repository)).toBe(
    false,
  );
  expect(isMainCi({ ...valid, event: 'pull_request' }, valid.head_sha, repository)).toBe(false);
  expect(isMainCi({ ...valid, path: '.github/workflows/native.yml' }, valid.head_sha, repository)).toBe(false);
  expect(isMainCi(valid, 'different-source-sha', repository)).toBe(false);
});
