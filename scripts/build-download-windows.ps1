$ErrorActionPreference = 'Stop'
$version = $env:DOWNLOAD_VERSION
if ($version -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Invalid desktop build version.' }
if ((& git rev-parse HEAD) -ne $env:DOWNLOAD_SHA) { throw 'Build checkout SHA differs from reviewed main.' }
& bun (Join-Path $PSScriptRoot 'desktop-download-version.ts') stamp $env:DOWNLOAD_SOURCE_VERSION $version
if ($LASTEXITCODE -ne 0) { throw 'Desktop stamp failed.' }
& bunx --package '@tauri-apps/cli@2.12.2' tauri build --ci --target x86_64-pc-windows-msvc --bundles nsis -- --locked
if ($LASTEXITCODE -ne 0) { throw 'Windows installer build failed.' }
$target = 'src-tauri/target/x86_64-pc-windows-msvc/release'
$expected = "Deckoland_${version}_x64-setup.exe"
$installer = Get-Item -LiteralPath "$target/bundle/nsis/$expected"
$app = Get-Item -LiteralPath "$target/deckoland.exe"
foreach ($binary in @($app, $installer)) {
  if ($binary.VersionInfo.ProductVersion -notin @($version, "$version.0")) {
    throw "Incorrect product version in $($binary.Name)."
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $binary.FullName
  if ($signature.Status -ne 'NotSigned') { throw "Unexpected signature status in $($binary.Name)." }
}
$destination = Join-Path $env:RUNNER_TEMP 'verified-deckoland-download'
New-Item -ItemType Directory -Path $destination | Out-Null
Copy-Item -LiteralPath $installer.FullName -Destination (Join-Path $destination $expected)
@{
  sourceSha = $env:DOWNLOAD_SHA
  sourceVersion = $env:DOWNLOAD_SOURCE_VERSION
  desktopVersion = $version
  baseTag = $env:DOWNLOAD_BASE_TAG
  baseSha = $env:DOWNLOAD_BASE_SHA
  buildRunId = $env:GITHUB_RUN_ID
  ciRunId = $env:DOWNLOAD_CI_RUN
  ciAttempt = $env:DOWNLOAD_CI_ATTEMPT
  windows = @{
    filename = $expected
    sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $installer.FullName).Hash.ToLowerInvariant()
    authenticode = 'NotSigned'
  }
} | ConvertTo-Json -Depth 3 | Set-Content -Encoding utf8 -LiteralPath (Join-Path $destination 'BUILD-INFO.json')
