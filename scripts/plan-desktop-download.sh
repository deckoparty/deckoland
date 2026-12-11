#!/usr/bin/env bash
set -euo pipefail

repo="${GITHUB_REPOSITORY:?}"
sha="${DOWNLOAD_SHA:?}"
run="${DOWNLOAD_CI_RUN:?}"
attempt="${DOWNLOAD_CI_ATTEMPT:?}"
[[ "$repo" == deckoparty/deckoland && "$sha" =~ ^[0-9a-f]{40}$ && "$run" =~ ^[0-9]+$ && "$attempt" =~ ^[0-9]+$ ]] || exit 1
[[ "$(git rev-parse HEAD)" == "$sha" ]] || exit 1
newest="$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)"
[[ "$newest" == "$sha" ]] || { echo '::notice::Main moved; skipping desktop release.'; exit 0; }

available="$(gh api "repos/$repo/actions/runs/$run/attempts/$attempt" --jq   "select(.head_sha == \"$sha\" and .head_branch == \"main\" and .path == \".github/workflows/ci.yml\" and (.event == \"push\" or .event == \"workflow_dispatch\")) | .conclusion")"
[[ "$available" == success ]] || { echo '::error::Require successful exact main CI.'; exit 1; }
jobs="$(gh api --paginate --slurp "repos/$repo/actions/runs/$run/attempts/$attempt/jobs?per_page=100")"
for job in check deploy; do
  [[ "$(jq -r --arg job "$job" '[.[].jobs[]|select(.name==$job)][0].conclusion' <<< "$jobs")" == success ]] ||
    { echo "::error::$job did not pass on the main production CI attempt."; exit 1; }
done

temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
git fetch --tags origin
gh api --paginate --slurp "repos/$repo/releases?per_page=100" > "$temp/releases"
git tag -l 'v*' > "$temp/tags"
plan="$(bun scripts/desktop-download-version.ts plan "$temp/tags" "$temp/releases")"
source="$(jq -er .source <<< "$plan")"
version="$(jq -er .version <<< "$plan")"
base="$(jq -er .baseTag <<< "$plan")"
base_sha="$(git rev-parse --verify "refs/tags/$base^{commit}")"
git merge-base --is-ancestor "$base_sha" "$sha" || { echo '::error::Last release is outside reviewed main history.'; exit 1; }
if git tag --points-at "$sha" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo '::notice::This exact SHA already has a release tag; no duplicate.'
  exit 0
fi
if git diff --quiet "$base_sha" "$sha" -- src desktop src-tauri maps licenses     package.json bun.lock scripts/build.ts scripts/build-desktop.ts; then
  echo '::notice::No desktop source changes since the last release.'
  exit 0
fi
{
  echo "version=$version"
  echo "source=$source"
  echo "base=$base"
  echo "base_sha=$base_sha"
  echo "sha=$sha"
} >> "$GITHUB_OUTPUT"
