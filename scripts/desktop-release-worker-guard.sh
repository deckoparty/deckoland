#!/usr/bin/env bash
set -euo pipefail

tag="${1:?Missing release tag}"
repo="${GITHUB_REPOSITORY:?}"
sha="${GITHUB_SHA:?}"
run="${GITHUB_RUN_ID:?}"
[[ "$repo" == deckoparty/deckoland && "$sha" =~ ^[a-f0-9]{40}$ && "$run" =~ ^[0-9]+$ && "$tag" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || exit 1

releases="$(gh api --paginate "repos/$repo/releases?per_page=100" --jq ".[] | select(.tag_name == \"$tag\") | .id")"
[[ -z "$releases" ]] || { echo '::error::A draft or published release already exists for this tag.'; exit 1; }
# The release workflow serialises main workers. This also makes an accidental
# duplicate dispatch fail before any signing environment approval or build.
prior="$(gh api --paginate "repos/$repo/actions/workflows/desktop-release.yml/runs?event=workflow_dispatch&branch=main&head_sha=$sha&per_page=100" --jq   ".workflow_runs[] | select(.display_title == \"Desktop release $tag · $sha\" and .id < $run and (.status != \"completed\" or .conclusion == \"success\")) | .id")"
[[ -z "$prior" ]] || { echo '::error::A previous matching worker is active or passed; this duplicate will not build.'; exit 1; }
