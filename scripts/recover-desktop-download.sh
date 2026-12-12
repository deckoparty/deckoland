#!/usr/bin/env bash
set -euo pipefail
repo="${GITHUB_REPOSITORY:?}"
[[ "$repo" == deckoparty/deckoland ]] || exit 1
policy="$(cd "$(dirname "$0")"; pwd)"
inventory="$(gh api --paginate --slurp "repos/$repo/releases?per_page=100")"
drafts="$(jq -c '[.[][] | select(.draft and ((.body // "") | contains("<!-- deckoland-desktop-download-v1:")))]' <<< "$inventory")"
count="$(jq length <<< "$drafts")"
[[ "$count" -le 1 ]] || { echo '::error::More than one private Downloads receipt; manual review required.'; exit 1; }
[[ "$count" -eq 1 ]] || exit 0
draft="$(jq -c '.[0]' <<< "$drafts")"
receipt="$(jq -ce '
  select(.author.login=="github-actions[bot]" and (.prerelease|not))
  | (.body | capture("(?m)^<!-- deckoland-desktop-download-v1:(?<receipt>[^\n]+) -->$").receipt | fromjson) as $r
  | select(.tag_name==("v"+$r.version) and .target_commitish==$r.sha)
  | $r + {id:(.id|tostring)}
  | select(([.id,.run,.ci,.attempt] | all(test("^[0-9]+$")))
      and ([.sha,.previous] | all(test("^[0-9a-f]{40}$")))
      and ([.version,.source] | all(test("^[0-9]+[.][0-9]+[.][0-9]+$")))
      and (.base|test("^v[0-9]+[.][0-9]+[.][0-9]+$")))
' <<< "$draft")"
export DOWNLOAD_SHA="$(jq -r .sha <<< "$receipt")"
export DOWNLOAD_VERSION="$(jq -r .version <<< "$receipt")"
export DOWNLOAD_SOURCE_VERSION="$(jq -r .source <<< "$receipt")"
export DOWNLOAD_BASE_TAG="$(jq -r .base <<< "$receipt")"
export DOWNLOAD_BASE_SHA="$(jq -r .previous <<< "$receipt")"
export DOWNLOAD_BUILD_RUN="$(jq -r .run <<< "$receipt")"
export DOWNLOAD_CI_RUN="$(jq -r .ci <<< "$receipt")"
export DOWNLOAD_CI_ATTEMPT="$(jq -r .attempt <<< "$receipt")"
export DOWNLOAD_RECOVER_ID="$(jq -r .id <<< "$receipt")"
# Download only the same repository's protected workflow's original exact artifact,
# never the current run or any pull_request artifact.
run="$(gh api "repos/$repo/actions/runs/$DOWNLOAD_BUILD_RUN")"
jq -e --arg repo "$repo" '
  .head_branch=="main" and .head_repository.full_name==$repo
  and .path==".github/workflows/desktop-downloads.yml"
  and (.event=="workflow_run" or .event=="schedule" or .event=="workflow_dispatch")
' <<< "$run" >/dev/null
plan="$(DOWNLOAD_RESERVED_TAG="v$DOWNLOAD_VERSION" DOWNLOAD_RESERVED_ID="$DOWNLOAD_RECOVER_ID" "$policy/plan-desktop-download.sh")"
jq -e --arg sha "$DOWNLOAD_SHA" --arg version "$DOWNLOAD_VERSION" --arg previous "$DOWNLOAD_BASE_SHA" \
  --arg ci "$DOWNLOAD_CI_RUN" --arg attempt "$DOWNLOAD_CI_ATTEMPT" '
    .sha==$sha and .version==$version and .base_sha==$previous and .ci_run==$ci and .ci_attempt==$attempt
  ' <<< "$plan" >/dev/null
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
gh run download "$DOWNLOAD_BUILD_RUN" --repo "$repo" --name "deckoland-download-windows-$DOWNLOAD_SHA" --dir "$temp"
"$policy/publish-desktop-download.sh" "$temp"
echo "recovered_tag=v$DOWNLOAD_VERSION" >> "${GITHUB_OUTPUT:?}"
