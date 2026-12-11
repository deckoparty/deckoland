#!/usr/bin/env bash
set -euo pipefail
for setting in APPLE_TEAM_ID ASC_KEY_ID ASC_ISSUER_ID ASC_KEY_P8_BASE64; do
  if [[ -z "${!setting:-}" ]]; then
    printf '::error::Missing %s in the App Store production environment.\n' "$setting" >&2
    exit 1
  fi
done
[[ "$APPLE_TEAM_ID" =~ ^[0-9A-Z]{10}$ && "$ASC_KEY_ID" =~ ^[0-9A-Z]{10}$ && "$ASC_ISSUER_ID" =~ ^[0-9A-Fa-f-]{36}$ ]] || {
  echo '::error::Invalid Apple team, key, or issuer identifier format.' >&2
  exit 1
}
if [[ -n "${DECKO_IOS_TEST_PORT:-}" ]]; then
  echo '::error::Refusing to upload a build with the simulator server override.' >&2
  exit 1
fi
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/deckoland-asc.XXXXXX")"
trap 'rm -rf "$work"' EXIT
umask 077
key="$work/AuthKey_$ASC_KEY_ID.p8"
printf '%s' "$ASC_KEY_P8_BASE64" | base64 -D > "$key"
unset ASC_KEY_P8_BASE64

auth=(
  -allowProvisioningUpdates
  -authenticationKeyPath "$key"
  -authenticationKeyID "$ASC_KEY_ID"
  -authenticationKeyIssuerID "$ASC_ISSUER_ID"
)
archive="$work/Deckoland.xcarchive"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  "${auth[@]}" DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
  CURRENT_PROJECT_VERSION="${GITHUB_RUN_NUMBER:-1}.${GITHUB_RUN_ATTEMPT:-1}" archive

cat > "$work/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>testFlightInternalTestingOnly</key><true/>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>$APPLE_TEAM_ID</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$work/ExportOptions.plist" \
  -exportPath "$work/export" "${auth[@]}"
