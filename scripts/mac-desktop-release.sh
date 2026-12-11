#!/usr/bin/env bash
set -euo pipefail

for setting in APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY APPLE_API_KEY APPLE_API_ISSUER NOTARY_KEY_P8_BASE64; do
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

bunx --package @tauri-apps/cli@2.12.2 tauri build --ci --target universal-apple-darwin --bundles dmg -- --locked
bundle=src-tauri/target/universal-apple-darwin/release/bundle
dmgs=("$bundle"/dmg/*.dmg)
apps=("$bundle"/macos/*.app)
[[ ${#dmgs[@]} == 1 && -f "${dmgs[0]}" && ${#apps[@]} == 1 && -d "${apps[0]}" ]] || exit 1
codesign --verify --deep --strict "${apps[0]}"
xcrun stapler validate "${apps[0]}"
xcrun notarytool submit "${dmgs[0]}" --key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER" --wait
xcrun stapler staple "${dmgs[0]}"
xcrun stapler validate "${dmgs[0]}"
hdiutil verify "${dmgs[0]}"

out="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/deckoland-signed-output"
mkdir -p "$out"
cp "${dmgs[0]}" "$out/"
(cd "$out" && shasum -a 256 ./*.dmg > SHA256SUMS)
