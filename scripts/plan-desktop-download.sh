#!/usr/bin/env bash
set -euo pipefail

repo="${GITHUB_REPOSITORY:?}"
[[ "$repo" == deckoparty/deckoland ]] || exit 1
policy="$(cd "$(dirname "$0")"; pwd)"
plan_version() { bun "$policy/desktop-download-version.ts" plan "$temp/tags" "$temp/releases" "${1:-$(jq -er .version package.json)}"; }

temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
branch="$(gh api "repos/$repo/branches/main")"
[[ "$(jq -er .protected <<< "$branch")" == true ]] || { echo '::error::Main is not protected.' >&2; exit 1; }
main_sha="$(jq -er .commit.sha <<< "$branch")"
pinned="${DOWNLOAD_SHA:-}"
[[ -z "$pinned" || "$pinned" =~ ^[0-9a-f]{40}$ ]] || exit 1
git fetch --tags origin refs/heads/main
[[ "$(git rev-parse FETCH_HEAD)" == "$main_sha" ]] || { echo '::notice::Main changed while reading; retry at next wake.' >&2; exit 0; }

# The list endpoint can lag behind draft creation and publication. Never
# allocate a second version from an inventory missing our last write.
reservation="${DOWNLOAD_RESERVED_TAG:-}"
recovered="${DOWNLOAD_RECOVERED_TAG:-}"
for delay in 0 2 4 8 16; do
  if (( delay )); then sleep "$delay"; fi
  gh api --paginate --slurp "repos/$repo/releases?per_page=100" > "$temp/releases"
  if jq -e --arg tag "$reservation" --arg id "${DOWNLOAD_RESERVED_ID:-}" --arg recovered "$recovered" '
    ($tag == "" or any(.[][]; .tag_name == $tag and (.id|tostring) == $id and .draft)) and
    ($recovered == "" or any(.[][]; .tag_name == $recovered and (.draft|not) and (.prerelease|not)))
  ' "$temp/releases" >/dev/null; then
    break
  fi
  if (( delay == 16 )); then
    echo "::error::Release inventory did not confirm the expected draft ($reservation) or publication ($recovered)." >&2
    exit 1
  fi
  echo '::notice::Waiting for GitHub to list the previous release write.' >&2
done
git tag -l 'v*' > "$temp/tags"
if [[ -n "$reservation" ]]; then
  [[ "$reservation" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
  if reservation_sha="$(git rev-parse --verify "refs/tags/$reservation^{commit}" 2>/dev/null)"; then
    [[ "$reservation_sha" == "${DOWNLOAD_SHA:?}" ]] || exit 1
  fi
  jq -e --arg tag "$reservation" '
    ([.[][] | select(.tag_name==$tag)] | length==1 and .[0].draft) and
    all(.[][]; all(.assets[]; (.name | ascii_downcase) != "latest.json"))
  ' "$temp/releases" >/dev/null || { echo '::error::Conflicting draft or updater feed.' >&2; exit 1; }
  jq --arg tag "$reservation" 'map(map(select(.tag_name != $tag)))' "$temp/releases" > "$temp/other-releases"
  mv "$temp/other-releases" "$temp/releases"
  awk -v tag="$reservation" '$0 != tag' "$temp/tags" > "$temp/other-tags"
  mv "$temp/other-tags" "$temp/tags"
fi
inventory="$(plan_version)"
base="$(jq -er .baseTag <<< "$inventory")"
base_sha="$(git rev-parse --verify "refs/tags/$base^{commit}")"
rollout="$(git log --first-parent --diff-filter=A --format=%H "$main_sha" -- .github/workflows/desktop-downloads.yml | tail -1)"
[[ "$rollout" =~ ^[0-9a-f]{40}$ ]] || { echo '::error::No trusted Downloads rollout on main.' >&2; exit 1; }
git rev-list --first-parent "$main_sha" > "$temp/history"
ordered="$(bun "$policy/desktop-download-cadence.ts" order "$temp/history" "$base_sha" "$rollout" "$pinned")"

while IFS= read -r sha; do
  [[ -n "$sha" ]] || continue
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || exit 1
  associated="$(gh api --paginate "repos/$repo/commits/$sha/pulls?per_page=100" --jq     ".[] | select(.merge_commit_sha == \"$sha\" and .merged_at != null and .base.ref == \"main\" and .base.repo.full_name == \"$repo\") | .number")"
  if [[ -z "$associated" ]]; then
    echo "::notice::$sha is not an exact merged main PR; no desktop version allocated." >&2
    continue
  fi
  if git diff --quiet "$base_sha" "$sha" -- src desktop src-tauri maps licenses       package.json bun.lock scripts/build.ts scripts/build-desktop.ts; then
    echo "::notice::PR #$associated $sha adds no desktop changes after $base; skipping this snapshot." >&2
    continue
  fi
  if [[ "$(git tag --points-at "$sha" | grep -Fxv "$reservation" | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' || true)" != '' ]]; then
    echo "::error::PR #$associated $sha already has a reserved tag without a completed stable release; do not retag it." >&2
    exit 1
  fi
  if [[ -n "$pinned" ]]; then
    saved_id="${DOWNLOAD_CI_RUN:?}"
    saved_attempt="${DOWNLOAD_CI_ATTEMPT:?}"
    [[ "$saved_id" =~ ^[0-9]+$ && "$saved_attempt" =~ ^[0-9]+$ ]] || exit 1
    gh api "repos/$repo/actions/runs/$saved_id/attempts/$saved_attempt" |
      jq -c '[{workflow_runs:[.]}]' > "$temp/ci"
  else
    gh api --paginate --slurp "repos/$repo/actions/workflows/ci.yml/runs?branch=main&head_sha=$sha&per_page=100" > "$temp/ci"
  fi
  ci="$(bun "$policy/desktop-download-cadence.ts" ci "$temp/ci" "$sha" "$repo")"
  ci_id="$(jq -r 'sort_by(.created_at) | last | .id // empty' <<< "$ci")"
  run_attempt="$(jq -r 'sort_by(.created_at) | last | .run_attempt // empty' <<< "$ci")"
  if [[ -z "$ci_id" || -z "$run_attempt" ]]; then
    echo "::notice::PR #$associated $sha has no exact on-main CI. This snapshot is not eligible." >&2
    continue
  fi
  jobs="$(gh api --paginate --slurp "repos/$repo/actions/runs/$ci_id/attempts/$run_attempt/jobs?per_page=100")"
  checked="$(jq -r '[.[].jobs[] | select(.name=="check")][0].conclusion // "pending"' <<< "$jobs")"
  if [[ "$checked" != success ]]; then
    echo "::notice::PR #$associated $sha does not have a successful exact main check (result: $checked; run $ci_id)." >&2
    continue
  fi
  source="$(git show "$sha:package.json" | jq -er .version)"
  result="$(plan_version "$source")"
  version="$(jq -er .version <<< "$result")"
  # Retain the main policy's configured version as a lower bound even when the prior merge used older source.
  policy_candidate="$(jq -er .version <<< "$inventory")"
  version="$(printf '%s\n%s\n' "$version" "$policy_candidate" | sort -V | tail -1)"
  jq -cn --arg sha "$sha" --arg source "$source" --arg version "$version" --arg base "$base" \
    --arg base_sha "$base_sha" --arg ci_run "$ci_id" --arg ci_attempt "$run_attempt" \
    '{sha:$sha,source:$source,version:$version,base:$base,base_sha:$base_sha,ci_run:$ci_run,ci_attempt:$ci_attempt}'
  exit 0
done <<< "$ordered"
echo '::notice::No eligible unreleased protected-main desktop snapshot.' >&2
