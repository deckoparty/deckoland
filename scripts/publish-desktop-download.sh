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
  proposed="$(DOWNLOAD_RESERVED_TAG="${1:-}" "$policy/plan-desktop-download.sh")"
  [[ -n "$proposed" ]] || { echo '::error::No verified next protected-main commit to publish.'; return 1; }
  result="$(jq -er --arg sha "$sha" --arg version "$version" --arg source "$source" --arg base "$base"     --arg previous "$base_sha" --arg ci "$ci_run" --arg attempt "$ci_attempt" '
    .sha == $sha and .version == $version and .source == $source and .base == $base
    and .base_sha == $previous and .ci_run == $ci and .ci_attempt == $attempt
  ' <<< "$proposed")" || return 1
  [[ "$result" == true ]]
}
verify_plan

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
# The tag anchors source; BUILD-INFO records the reproducible desktop-only stamp.
gh api --method POST "repos/$repo/git/refs" -f ref="refs/tags/$tag" -f sha="$sha" --silent
cat > "$temp/notes" <<NOTES
Windows x64 manual download. This installer is unsigned; Windows SmartScreen may show a warning. This release does not enable in-app updates.

macOS is not included until a separately notarized installer of this exact version is verified and attached.

Desktop version: $version
Source revision: $sha (source version $source)
Exact protected-main CI: https://github.com/$repo/actions/runs/$ci_run/attempts/$ci_attempt
See BUILD-INFO.json and SHA256SUMS.txt for reproducibility and verification.
NOTES
gh release create "$tag" "$assets/$installer" "$assets/BUILD-INFO.json" "$assets/SHA256SUMS.txt"   --repo "$repo" --verify-tag --draft --title "Deckoland $tag" --notes-file "$temp/notes"
expected="$(for file in "$installer" BUILD-INFO.json SHA256SUMS.txt; do
  printf '%s sha256:%s\n' "$file" "$(sha256sum "$assets/$file" | cut -d ' ' -f1)"
done | sort)"
uploaded="$(gh release view "$tag" --repo "$repo" --json assets,isDraft,isPrerelease --jq '
  select(.isDraft and (.isPrerelease | not)) |
  .assets[] | select(.state=="uploaded" and .size>0) | "\(.name) \(.digest)"' | sort)"
[[ "$uploaded" == "$expected" ]] || { echo '::error::Remote draft digests do not match.'; exit 1; }
# Recheck exact ordering, CI and the updater lane. The planner recognizes only
# this run's confirmed private draft as its still-unpublished reservation.
verify_plan "$tag"
[[ "$(gh api "repos/$repo/commits/refs%2Ftags%2F$tag" --jq .sha)" == "$sha" ]] || exit 1
gh release edit "$tag" --repo "$repo" --draft=false --prerelease=false --latest
