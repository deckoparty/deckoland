#!/usr/bin/env bash
set -euo pipefail
repo="${GITHUB_REPOSITORY:?}"
sha="${DOWNLOAD_SHA:?}"
version="${DOWNLOAD_VERSION:?}"
source="${DOWNLOAD_SOURCE_VERSION:?}"
base="${DOWNLOAD_BASE_TAG:?}"
base_sha="${DOWNLOAD_BASE_SHA:?}"
run="${DOWNLOAD_BUILD_RUN:?}"
ci_run="${DOWNLOAD_CI_RUN:?}"
ci_attempt="${DOWNLOAD_CI_ATTEMPT:?}"
tag="v$version"
[[ "$repo" == deckoparty/deckoland && "$sha" =~ ^[0-9a-f]{40}$ && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
policy="$(cd "$(dirname "$0")"; pwd)"
verify_plan() {
  local proposed result
  proposed="$(DOWNLOAD_RESERVED_TAG="${1:-}" DOWNLOAD_RESERVED_ID="$release_id" "$policy/plan-desktop-download.sh")"
  [[ -n "$proposed" ]] || { echo '::error::No verified next protected-main commit to publish.'; return 1; }
  result="$(jq -er --arg sha "$sha" --arg version "$version" --arg source "$source" --arg base "$base"     --arg previous "$base_sha" --arg ci "$ci_run" --arg attempt "$ci_attempt" '
    .sha == $sha and .version == $version and .source == $source and .base == $base
    and .base_sha == $previous and .ci_run == $ci and .ci_attempt == $attempt
  ' <<< "$proposed")" || return 1
  [[ "$result" == true ]]
}
installer="Deckoland_${version}_x64-setup.exe"
assets="${1:?Missing verified downloads}"
[[ -s "$assets/$installer" && -s "$assets/BUILD-INFO.json" ]] || exit 1
[[ "$(find "$assets" -maxdepth 1 -type f | wc -l | tr -d ' ')" == 2 ]] || exit 1
hash="$(sha256sum "$assets/$installer" | cut -d ' ' -f1)"
jq -e --arg sha "$sha" --arg version "$version" --arg source "$source" --arg base "$base"   --arg previous "$base_sha" --arg run "$run" --arg ci "$ci_run" --arg attempt "$ci_attempt" --arg name "$installer" --arg hash "$hash" '
  .sourceSha == $sha and .desktopVersion == $version and .sourceVersion == $source
  and .baseTag == $base and .baseSha == $previous and .buildRunId == $run
  and .ciRunId == $ci and .ciAttempt == $attempt
  and .windows.filename == $name and .windows.sha256 == $hash and .windows.authenticode == "NotSigned"
' "$assets/BUILD-INFO.json" >/dev/null
printf '%s  %s\n' "$hash" "$installer" > "$assets/SHA256SUMS.txt"

temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
# Persist ownership and byte digests together before any separate tag/asset write.
receipt="$(jq -cn --arg sha "$sha" --arg version "$version" --arg source "$source" --arg base "$base" \
  --arg previous "$base_sha" --arg run "$run" --arg ci "$ci_run" --arg attempt "$ci_attempt" \
  --arg installer "$hash" --arg info "$(sha256sum "$assets/BUILD-INFO.json" | cut -d ' ' -f1)" \
  --arg sums "$(sha256sum "$assets/SHA256SUMS.txt" | cut -d ' ' -f1)" \
  '{sha:$sha,version:$version,source:$source,base:$base,previous:$previous,run:$run,ci:$ci,attempt:$attempt,installer:$installer,info:$info,sums:$sums}')"
cat > "$temp/notes" <<NOTES
Windows x64 manual download. This installer is unsigned; Windows SmartScreen may show a warning. This release does not enable in-app updates.

macOS is not included until a separately notarized installer of this exact version is verified and attached.

Desktop version: $version
Source revision: $sha (source version $source)
Exact protected-main CI: https://github.com/$repo/actions/runs/$ci_run/attempts/$ci_attempt
See BUILD-INFO.json and SHA256SUMS.txt for reproducibility and verification.

<!-- deckoland-desktop-download-v1:$receipt -->
NOTES
release_id="${DOWNLOAD_RECOVER_ID:-}"
if [[ -z "$release_id" ]]; then
  verify_plan
  # GitHub draft creation records the future tag and its exact target before upload.
  release_id="$(gh api --method POST "repos/$repo/releases" -f tag_name="$tag" -f target_commitish="$sha" \
    -f name="Deckoland $tag" -F draft=true -F prerelease=false -f make_latest=false -F body=@"$temp/notes" --jq .id)"
fi
[[ "$release_id" =~ ^[0-9]+$ ]] || exit 1
read_draft() {
  gh api "repos/$repo/releases/$release_id" | jq -ce \
    --arg tag "$tag" --arg sha "$sha" --argjson id "$release_id" --rawfile body "$temp/notes" '
      select(.id==$id and .draft and (.prerelease|not) and .author.login=="github-actions[bot]"
        and .tag_name==$tag and .target_commitish==$sha and ((.body|sub("\n$"; ""))==($body|sub("\n$"; ""))))
    '
}
verify_plan "$tag"
draft="$(read_draft)"
expected="$(for file in "$installer" BUILD-INFO.json SHA256SUMS.txt; do
  printf '%s sha256:%s\n' "$file" "$(sha256sum "$assets/$file" | cut -d ' ' -f1)"
done | sort)"
verify_assets() {
  local all="${1:-}" existing
  existing="$(jq -r '.assets[] | if .state=="uploaded" and .size>0 then "\(.name) \(.digest)" else "invalid" end' <<< "$draft" | sort)"
  if [[ "$all" == complete ]]; then [[ "$existing" == "$expected" ]]
  elif [[ -n "$existing" ]]; then
    [[ -z "$(comm -23 <(printf '%s\n' "$existing") <(printf '%s\n' "$expected"))" ]]
  fi
}
verify_assets || { echo '::error::Refusing an unexpected or incomplete draft asset record.'; exit 1; }
# Upload by verified release ID, and never use --clobber or delete.
for file in "$installer" BUILD-INFO.json SHA256SUMS.txt; do
  if ! jq -e --arg file "$file" 'any(.assets[]; .name==$file)' <<< "$draft" >/dev/null; then
    gh api --method POST "https://uploads.github.com/repos/$repo/releases/$release_id/assets?name=$file" \
      -H 'Content-Type: application/octet-stream' --input "$assets/$file" --silent
  fi
done
draft="$(read_draft)"
verify_assets complete || { echo '::error::Remote draft digests do not match.'; exit 1; }
verify_plan "$tag"
# If GitHub creates the tag while publishing, target_commitish was already verified.
# Explicitly reserving after the owned draft makes the intended target check independent.
if [[ -z "$(git tag -l "$tag")" ]]; then
  gh api --method POST "repos/$repo/git/refs" -f ref="refs/tags/$tag" -f sha="$sha" --silent
fi
[[ "$(gh api "repos/$repo/commits/refs%2Ftags%2F$tag" --jq .sha)" == "$sha" ]] || exit 1
verify_plan "$tag"
draft="$(read_draft)"
verify_assets complete || exit 1
gh api --method PATCH "repos/$repo/releases/$release_id" -F draft=false -f make_latest=true --silent
printf 'Published [%s](https://github.com/%s/releases/tag/%s) from `%s`.\n' \
  "$tag" "$repo" "$tag" "$sha" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
