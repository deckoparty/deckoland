#!/usr/bin/env bash
set -euo pipefail

repo="${GITHUB_REPOSITORY:?}"
sha="${GITHUB_RELEASE_SHA:?}"
run="${GITHUB_CI_RUN_ID:?}"
attempt="${GITHUB_CI_ATTEMPT:?}"

[[ "$repo" == deckoparty/deckoland && "$sha" =~ ^[a-f0-9]{40}$ && "$run" =~ ^[0-9]+$ && "$attempt" =~ ^[0-9]+$ ]] || exit 1
if [[ "${MAC_DESKTOP_RELEASE_ENABLED:-}" != true || "${WINDOWS_DESKTOP_RELEASE_ENABLED:-}" != true || -z "${DECKOLAND_UPDATER_PUBLIC_KEY:-}" ]]; then
  echo '::notice::Desktop signing prerequisites are not enabled; no release tag was written.'
  exit 0
fi

current() {
  [[ "$(git rev-parse --verify HEAD)" == "$sha" &&
     "$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)" == "$sha" ]]
}
if ! current; then
  echo '::notice::A newer protected main revision superseded this announcement.'
  exit 0
fi

# Do not trust the mere existence of a successful Actions run: require exact CI
# source, branch, SHA and that run attempt's aggregate check.
decision="$(gh api "repos/$repo/actions/runs/$run/attempts/$attempt" --jq   ". | select(.head_sha == \"$sha\" and .head_branch == \"main\" and .path == \".github/workflows/ci.yml\" and (.event == \"push\" or .event == \"workflow_dispatch\")) | .conclusion")"
[[ "$decision" == success ]] || { echo '::error::Not the successful main CI job for this version.'; exit 1; }
checked="$(gh api "repos/$repo/actions/runs/$run/attempts/$attempt/jobs?per_page=100" --jq   '[.jobs[] | select(.name=="check")][0].conclusion')"
[[ "$checked" == success ]] || { echo '::error::Exact main aggregate CI check did not pass.'; exit 1; }

version="$(bun scripts/release-version.ts)"
tag="v$version"
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || exit 1

# Include drafts, prereleases, and reserved tags; don't overwrite or dispatch
# the same release twice, and won't bump or write package, Cargo or iOS source.
refs="$(gh api --paginate "repos/$repo/git/matching-refs/tags/v?per_page=100" --jq '.[] | .ref | sub("^refs/tags/"; "")')"
highest="$(printf '%s\n' "$refs" |
  { grep -E '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' || true; } |
  sort -V | tail -n 1)"
if [[ -n "$highest" && ( "$highest" == "$tag" || "$(printf '%s\n%s\n' "$highest" "$tag" | sort -V | tail -n 1)" != "$tag" ) ]]; then
  echo "::notice::Source version $version is already reserved or not newer than $highest."
  exit 0
fi
current || { echo '::notice::Protected main changed before announcing.'; exit 0; }

# No PAT or bypass: a ruleset rejection halts the announcement. GitHub doesn't
# run push workflows for GITHUB_TOKEN-created tags, so dispatch checked main.
gh api --method POST "repos/$repo/git/refs" -f ref="refs/tags/$tag" -f sha="$sha" --silent
current || { echo '::notice::Main changed after tagging; the obsolete tag will not be built.'; exit 0; }
gh workflow run desktop-release.yml --repo "$repo" --ref main -f release_tag="$tag"
