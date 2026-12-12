#!/usr/bin/env bash
set -euo pipefail
distribution=${1:-internal}
case "$distribution" in
  internal) internal_only='<true/>' ;;
  external) internal_only='<false/>' ;;
  *) echo '::error::TestFlight distribution must be internal or external.' >&2; exit 1 ;;
esac
asset="ios/App/App/public/index.html"
solo_stamp='name="deckoland-distribution" content="solo-external"'
if [ ! -f "$asset" ]; then
  echo '::error::No synchronized iPhone bundle found.' >&2
  exit 1
fi
if [ "$distribution" = external ]; then
  if ! grep -Fq "$solo_stamp" "$asset" || ! grep -Fq "connect-src 'none'" "$asset"; then
    echo '::error::External TestFlight requires the offline solo iPhone bundle.' >&2
    exit 1
  fi
elif grep -Fq "$solo_stamp" "$asset"; then
  echo '::error::This is the external solo bundle, not the normal internal build.' >&2
  exit 1
fi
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
# Manual and automatic jobs use a common serialized queue, not independent
# GitHub workflow run counters. Each UTC ten-second bucket after 2026-01-01
# maps to a unique numeric CFBundleVersion (4/2/2 digits), above legacy builds.
now=$(date -u +%s)
epoch=1767225600
bucket=$(( (now - epoch) / 10 ))
major=$((1000 + bucket / 10000))
if (( now < epoch || major > 9999 )); then
  echo '::error::UTC clock is outside the TestFlight build number range.' >&2
  exit 1
fi
build_number="$major.$((bucket / 100 % 100)).$((bucket % 100))"
echo "::notice::Archiving $distribution TestFlight build $build_number."
archive="$work/Deckoland.xcarchive"
# An ephemeral runner has no Apple Development identity. Do not create one
# on every archive. Xcode signs for distribution during authenticated export.
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  CODE_SIGNING_ALLOWED=NO CURRENT_PROJECT_VERSION="$build_number" archive

app="$archive/Products/Applications/App.app"
[[ "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" == party.decko.land &&
   "$(plutil -extract CFBundleVersion raw "$app/Info.plist")" == "$build_number" &&
   "$(plutil -extract CFBundleSupportedPlatforms.0 raw "$app/Info.plist")" == iPhoneOS ]] || {
  echo '::error::Unexpected archive identity, build number or device platform.' >&2
  exit 1
}
cmp "$asset" "$app/public/index.html"

cat > "$work/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>testFlightInternalTestingOnly</key>$internal_only
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>$APPLE_TEAM_ID</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$work/ExportOptions.plist" \
  -exportPath "$work/export" "${auth[@]}"

printf '%s TestFlight build `%s` uploaded from `%s`. Apple processing may still be pending.\n' \
  "$distribution" "$build_number" "${GITHUB_SHA:-local}" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
