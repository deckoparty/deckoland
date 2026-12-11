#!/usr/bin/env bash
set -euo pipefail

tag="${1:?Missing version tag}"
mode="${2:?Missing verification mode}"
repository="${GITHUB_REPOSITORY:?}"
expected_sha="${GITHUB_SHA:?}"
[[ "$repository" == deckoparty/deckoland ]] || { echo '::error::Not the official release repository.'; exit 1; }
[[ "$tag" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || { echo '::error::Expected a canonical vX.Y.Z tag.'; exit 1; }

verify_refs() {
  [[ "$(git rev-parse --verify HEAD)" == "$expected_sha" ]] || { echo '::error::Checkout does not match the release event SHA.'; return 1; }
  [[ "$(gh api "repos/$repository/commits/refs%2Ftags%2F$tag" --jq .sha)" == "$expected_sha" ]] || { echo '::error::Tag no longer matches the release event SHA.'; return 1; }
  [[ "$(gh api "repos/$repository/git/ref/heads/main" --jq .object.sha)" == "$expected_sha" ]] || { echo '::error::Release does not point to the current protected main commit.'; return 1; }
}

verify_refs
[[ "$mode" == refs-only ]] && exit 0
[[ "$mode" == wait-for-ci ]] || exit 1
bun scripts/release-version.ts "$tag"

# A PR or merge-group test isn't the final main revision. Require the CI
# workflow's actual aggregate 'check' job on exactly this protected main SHA.
for ((attempt=0; attempt<30; attempt++)); do
  ci="$(gh api "repos/$repository/actions/workflows/ci.yml/runs?branch=main&head_sha=$expected_sha&per_page=30" --jq '
    [.workflow_runs[] | select(.event == "push" or .event == "workflow_dispatch")] |
    sort_by(.created_at) | last | if . then [.id,.run_attempt] | @tsv else empty end')"
  if [[ -n "$ci" ]]; then
    read -r run run_attempt <<< "$ci"
    state="$(gh api "repos/$repository/actions/runs/$run/attempts/$run_attempt/jobs?per_page=100" --jq '
      [.jobs[] | select(.name=="check")][0] | if . then .conclusion // "pending" else "pending" end')"
    if [[ "$state" == success ]]; then
      verify_refs
      echo "CI check passed: https://github.com/$repository/actions/runs/$run/attempts/$run_attempt"
      exit 0
    fi
    if [[ "$state" != pending ]]; then
      echo "::error::The release SHA's required CI check did not pass ($state)."
      exit 1
    fi
  fi
  sleep 15
done
echo '::error::No successful main CI check for this exact release SHA.'
exit 1
