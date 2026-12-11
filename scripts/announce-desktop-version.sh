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

# A matching tag is a reservation, not evidence that dispatch succeeded.
refs="$(gh api --paginate "repos/$repo/git/matching-refs/tags/v?per_page=100" --jq '.[] | .ref | sub("^refs/tags/"; "")')"
if grep -Fxq "$tag" <<< "$refs"; then
  tag_sha="$(gh api "repos/$repo/commits/refs%2Ftags%2F$tag" --jq .sha)"
  [[ "$tag_sha" == "$sha" ]] || { echo '::error::Version tag exists on a different SHA; it will never be moved.'; exit 1; }
fi
highest="$(printf '%s\n' "$refs" |
  { grep -E '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' || true; } |
  sort -V | tail -n 1)"
if [[ -n "$highest" && "$(printf '%s\n%s\n' "$highest" "$tag" | sort -V | tail -n 1)" != "$tag" ]]; then
  echo "::notice::Source version $version is older than $highest."
  exit 0
fi

# Any draft/published release or prior dispatched worker blocks scheduling.
# A failed/cancelled worker can only be retried explicitly on protected main.
already_started() {
  local releases workers
  releases="$(gh api --paginate "repos/$repo/releases?per_page=100" --jq ".[] | select(.tag_name == \"$tag\") | .id")" || return 2
  workers="$(gh api --paginate "repos/$repo/actions/workflows/desktop-release.yml/runs?event=workflow_dispatch&branch=main&head_sha=$sha&per_page=100" --jq ".workflow_runs[] | select(.display_title == \"Desktop release $tag · $sha\") | .id")" || return 2
  [[ -n "$releases" || -n "$workers" ]]
}
ensure_unstarted() {
  local result
  if already_started; then
    echo "::notice::Release or desktop worker already exists for $tag; not dispatching again."
    exit 0
  else
    result=$?
    [[ "$result" == 1 ]] || { echo '::error::Could not verify release/worker history.'; exit 1; }
  fi
}
ensure_unstarted
current || { echo '::notice::Protected main changed before announcing.'; exit 0; }
if ! grep -Fxq "$tag" <<< "$refs"; then
  # No PAT or bypass. A ruleset rejection halts the announcement.
  gh api --method POST "repos/$repo/git/refs" -f ref="refs/tags/$tag" -f sha="$sha" --silent
fi

# GITHUB_TOKEN-created tags don't fire a push workflow. A transient dispatch
# error is ambiguous; poll for an accepted run before making a bounded retry.
for attempt in 1 2 3; do
  current || { echo '::notice::Main changed after tagging; the obsolete tag will not be built.'; exit 0; }
  [[ "$(gh api "repos/$repo/commits/refs%2Ftags%2F$tag" --jq .sha)" == "$sha" ]] || { echo '::error::Reserved tag changed before dispatch.'; exit 1; }
  ensure_unstarted
  if gh workflow run desktop-release.yml --repo "$repo" --ref main -f release_tag="$tag"; then
    exit 0
  fi
  for pause in 3 6 12; do
    sleep "$pause"
    ensure_unstarted
  done
done
echo '::error::Could not dispatch the desktop worker; rerun exact main CI or manually dispatch this protected tag.'
exit 1
