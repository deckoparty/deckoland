#!/usr/bin/env bash
set -euo pipefail

tag="${1:?Missing release tag}"
assets="${2:?Missing proved artifact directory}"
repository="${GITHUB_REPOSITORY:?}"
scripts/validate-desktop-release.sh "$tag" refs-only
version="$(bun scripts/release-version.ts "$tag")"
(cd "$assets" && sha256sum -c SHA256SUMS)

# Never make a past version Latest and never overwrite a previous release.
prior="$(gh api --paginate "repos/$repository/releases?per_page=100" --jq '
  .[] | select(.draft == false and .prerelease == false) | .tag_name' |
  { grep -E '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' || true; } |
  sort -V | tail -n 1)"
if [[ -n "$prior" && ( "$prior" == "$tag" || "$(printf '%s\n%s\n' "$prior" "$tag" | sort -V | tail -n 1)" != "$tag" ) ]]; then
  echo "::error::Expected a new stable version greater than $prior."
  exit 1
fi

expected=(deckoland-macos-universal.dmg deckoland-macos-universal.app.tar.gz deckoland-macos-universal.app.tar.gz.sig
          deckoland-windows-x64-setup.exe deckoland-windows-x64-setup.exe.sig latest.json SHA256SUMS)
files=()
expected_digests=()
for asset in "${expected[@]}"; do
  [[ -s "$assets/$asset" ]] || { echo "::error::Missing $asset"; exit 1; }
  files+=("$assets/$asset")
  digest="$(sha256sum "$assets/$asset" | cut -d ' ' -f 1)"
  expected_digests+=("$asset sha256:$digest")
done
# Stage first: a failed/interrupted upload cannot replace the production feed.
gh release create "$tag" "${files[@]}" --repo "$repository" --verify-tag --draft --title "Deckoland v$version" --generate-notes
received="$(gh release view "$tag" --repo "$repository" --json assets,isDraft,isPrerelease --jq '
  select(.isDraft and (.isPrerelease | not)) |
  .assets[] | select(.state=="uploaded" and .size>0) | "\(.name) \(.digest)"' | sort)"
[[ "$received" == "$(printf '%s\n' "${expected_digests[@]}" | sort)" ]] || { echo '::error::Uploaded draft assets or SHA-256 digests do not match.'; exit 1; }
# Verify no tag or main movement happened during upload.
scripts/validate-desktop-release.sh "$tag" refs-only
if [[ "${DESKTOP_AUTO_PUBLISH_ENABLED:-false}" != true ]]; then
  echo '::notice::Verified draft retained. Stable auto-publish is not enabled in desktop-release.'
  exit 0
fi
gh release edit "$tag" --repo "$repository" --draft=false --prerelease=false --latest
