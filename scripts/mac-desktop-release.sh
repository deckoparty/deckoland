#!/usr/bin/env bash
set -euo pipefail

for setting in DECKOLAND_UPDATER_PUBLIC_KEY TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PASSWORD APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY APPLE_API_KEY APPLE_API_ISSUER NOTARY_KEY_P8_BASE64; do
  if [[ -z "${!setting:-}" ]]; then
    printf '::error::Missing %s in the protected desktop-release environment.\n' "$setting" >&2
    exit 1
  fi
done
[[ "$APPLE_SIGNING_IDENTITY" == 'Developer ID Application:'* ]] || {
  echo '::error::Use the approved publisher’s Developer ID Application identity.' >&2
  exit 1
}
[[ "$APPLE_API_KEY" =~ ^[0-9A-Z]{10}$ && "$APPLE_API_ISSUER" =~ ^[0-9A-Fa-f-]{36}$ ]] || exit 1
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/deckoland-notary.XXXXXX")"
trap 'rm -rf "$work"' EXIT
umask 077
export APPLE_API_KEY_PATH="$work/AuthKey_$APPLE_API_KEY.p8"
printf '%s' "$NOTARY_KEY_P8_BASE64" | base64 -D > "$APPLE_API_KEY_PATH"
unset NOTARY_KEY_P8_BASE64

version="$(bun scripts/release-version.ts "${RELEASE_TAG:?}")"
bun -e 'console.log(JSON.stringify({bundle:{createUpdaterArtifacts:true},plugins:{updater:{pubkey:process.env.DECKOLAND_UPDATER_PUBLIC_KEY}}}))' > "$work/updater.json"
bunx --package @tauri-apps/cli@2.12.2 tauri build --ci --config "$work/updater.json" --target universal-apple-darwin --bundles app,dmg -- --locked
bundle=src-tauri/target/universal-apple-darwin/release/bundle
dmgs=("$bundle"/dmg/*.dmg)
apps=("$bundle"/macos/*.app)
[[ ${#dmgs[@]} == 1 && -f "${dmgs[0]}" && ${#apps[@]} == 1 && -d "${apps[0]}" ]] || exit 1
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "${apps[0]}/Contents/Info.plist")" == "$version" ]] || exit 1
codesign --verify --deep --strict "${apps[0]}"
xcrun stapler validate "${apps[0]}"
xcrun notarytool submit "${dmgs[0]}" --key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER" --wait
xcrun stapler staple "${dmgs[0]}"
xcrun stapler validate "${dmgs[0]}"
hdiutil verify "${dmgs[0]}"

out="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/deckoland-signed-output"
mkdir -p "$out"
archive="${apps[0]}.tar.gz"
[[ -s "$archive" && -s "$archive.sig" ]] || exit 1
mkdir "$work/archived"
tar -xzf "$archive" -C "$work/archived"
archived="$work/archived/${apps[0]##*/}"
[[ -d "$archived" && "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$archived/Contents/Info.plist")" == "$version" ]] || exit 1
codesign --verify --deep --strict "$archived"
xcrun stapler validate "$archived"
cp "${dmgs[0]}" "$out/deckoland-macos-universal.dmg"
cp "$archive" "$out/deckoland-macos-universal.app.tar.gz"
cp "$archive.sig" "$out/deckoland-macos-universal.app.tar.gz.sig"
