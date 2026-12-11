#!/usr/bin/env bash
set -euo pipefail
repo="${GITHUB_REPOSITORY:?}"
sha="${DOWNLOAD_SHA:?}"
version="${DOWNLOAD_VERSION:?}"
source="${DOWNLOAD_SOURCE_VERSION:?}"
base="${DOWNLOAD_BASE_TAG:?}"
base_sha="${DOWNLOAD_BASE_SHA:?}"
run="${DOWNLOAD_BUILD_RUN:?}"
tag="v$version"
[[ "$repo" == deckoparty/deckoland && "$sha" =~ ^[0-9a-f]{40}$ && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
[[ "$(git rev-parse HEAD)" == "$sha" ]] || exit 1
latest="$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)"
[[ "$latest" == "$sha" ]] || { echo '::notice::Main moved before desktop publishing.'; exit 0; }

installer="Deckoland_${version}_x64-setup.exe"
assets="${1:?Missing verified downloads}"
[[ -s "$assets/$installer" && -s "$assets/BUILD-INFO.json" ]] || exit 1
[[ "$(find "$assets" -maxdepth 1 -type f | wc -l | tr -d ' ')" == 2 ]] || exit 1
hash="$(sha256sum "$assets/$installer" | cut -d ' ' -f1)"
jq -e --arg sha "$sha" --arg version "$version" --arg source "$source" --arg base "$base"   --arg previous "$base_sha" --arg run "$run" --arg name "$installer" --arg hash "$hash" '
  .sourceSha == $sha and .desktopVersion == $version and .sourceVersion == $source
  and .baseTag == $base and .baseSha == $previous and .buildRunId == $run
  and .windows.filename == $name and .windows.sha256 == $hash and .windows.authenticode == "NotSigned"
' "$assets/BUILD-INFO.json" >/dev/null
printf '%s  %s\n' "$hash" "$installer" > "$assets/SHA256SUMS.txt"

temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
refresh() {
  git fetch --tags origin
  git tag -l 'v*' > "$temp/tags"
  gh api --paginate --slurp "repos/$repo/releases?per_page=100" > "$temp/releases"
}
refresh
planned="$(bun scripts/desktop-download-version.ts plan "$temp/tags" "$temp/releases")"
jq -e --arg version "$version" --arg source "$source" --arg base "$base"   '.version == $version and .source == $source and .baseTag == $base' <<< "$planned" >/dev/null
[[ "$(git rev-parse --verify "refs/tags/$base^{commit}")" == "$base_sha" ]] || exit 1
! git tag --points-at "$sha" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' || { echo '::error::This SHA already has a release tag.'; exit 1; }

# The tag anchors source; BUILD-INFO records the reproducible desktop-only stamp.
gh api --method POST "repos/$repo/git/refs" -f ref="refs/tags/$tag" -f sha="$sha" --silent
cat > "$temp/notes" <<NOTES
Windows x64 manual download. This installer is unsigned; Windows SmartScreen may show a warning. This release does not enable in-app updates.

macOS is not included until a separately notarized installer of this exact version is verified and attached.

Desktop version: $version
Source revision: $sha (source version $source)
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
# Recheck the signing lane and Latest right before promotion, excluding only our draft tag.
refresh
jq -e 'all(.[][]; all(.assets[]; (.name | ascii_downcase) != "latest.json"))' "$temp/releases" >/dev/null
jq --arg tag "$tag" 'map(map(select(.tag_name != $tag)))' "$temp/releases" > "$temp/other"
grep -Fxv "$tag" "$temp/tags" > "$temp/other-tags"
rechecked="$(bun scripts/desktop-download-version.ts plan "$temp/other-tags" "$temp/other")"
jq -e --arg version "$version" --arg base "$base" '.version == $version and .baseTag == $base' <<< "$rechecked" >/dev/null
[[ "$(gh api "repos/$repo/commits/refs%2Ftags%2F$tag" --jq .sha)" == "$sha" &&
   "$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)" == "$sha" ]] || { echo '::error::Main/tag changed; retaining draft.'; exit 1; }
gh release edit "$tag" --repo "$repo" --draft=false --prerelease=false --latest
