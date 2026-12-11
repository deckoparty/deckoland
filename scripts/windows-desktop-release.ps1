$ErrorActionPreference = 'Stop'
foreach ($name in @('DECKOLAND_UPDATER_PUBLIC_KEY','TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PASSWORD','WINDOWS_SIGNING_PFX','WINDOWS_SIGNING_PASSWORD','WINDOWS_SIGNING_THUMBPRINT','RELEASE_TAG')) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "Missing $name in desktop-release." }
}
if ($env:WINDOWS_SIGNING_THUMBPRINT -notmatch '^[a-fA-F0-9]{40}$') { throw 'Invalid Windows certificate thumbprint.' }
$version = (& bun scripts/release-version.ts $env:RELEASE_TAG)
if ($LASTEXITCODE -ne 0) { throw 'Release versions disagree.' }
$work = Join-Path $env:RUNNER_TEMP ([Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
$certificate = $null
try {
  $pfx = Join-Path $work 'signing.pfx'
  [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_SIGNING_PFX))
  $password = ConvertTo-SecureString $env:WINDOWS_SIGNING_PASSWORD -AsPlainText -Force
  $certificate = Import-PfxCertificate -FilePath $pfx -CertStoreLocation 'Cert:\CurrentUser\My' -Password $password
  if ($certificate.Thumbprint -ne $env:WINDOWS_SIGNING_THUMBPRINT -or !$certificate.HasPrivateKey) {
    throw 'The imported certificate does not match the approved publisher certificate.'
  }
  Remove-Item $pfx -Force
  Remove-Item Env:WINDOWS_SIGNING_PFX,Env:WINDOWS_SIGNING_PASSWORD
  $overlay = Join-Path $work 'updater.json'
  @{
    bundle = @{
      createUpdaterArtifacts = $true
      windows = @{
        certificateThumbprint = $certificate.Thumbprint
        digestAlgorithm = 'sha256'
        timestampUrl = 'https://timestamp.digicert.com'
        tsp = $true
      }
    }
    plugins = @{ updater = @{ pubkey = $env:DECKOLAND_UPDATER_PUBLIC_KEY } }
  } | ConvertTo-Json -Depth 8 | Set-Content -Path $overlay
  & bunx --package '@tauri-apps/cli@2.12.2' tauri build --ci --config $overlay --target x86_64-pc-windows-msvc --bundles nsis -- --locked
  if ($LASTEXITCODE -ne 0) { throw 'Windows signed build failed.' }
  $target = 'src-tauri/target/x86_64-pc-windows-msvc/release'
  $binaries = @(Get-Item "$target/deckoland.exe"; Get-ChildItem "$target/bundle/nsis/*-setup.exe")
  if ($binaries.Count -ne 2) { throw 'Expected exactly one app and one NSIS installer.' }
  foreach ($file in $binaries) {
    $checked = Get-AuthenticodeSignature $file.FullName
    if ($checked.Status -ne 'Valid' -or $checked.SignerCertificate.Thumbprint -ne $certificate.Thumbprint -or !$checked.TimeStamperCertificate) {
      throw "Invalid Authenticode signature or timestamp on $($file.Name)."
    }
    if ($file.VersionInfo.ProductVersion -notin @($version, "$version.0")) { throw "Invalid version in $($file.Name)." }
  }
  $out = Join-Path $env:RUNNER_TEMP 'deckoland-windows-signed'
  New-Item -ItemType Directory -Path $out | Out-Null
  $installer = $binaries[1].FullName
  Copy-Item $installer (Join-Path $out 'deckoland-windows-x64-setup.exe')
  Copy-Item "$installer.sig" (Join-Path $out 'deckoland-windows-x64-setup.exe.sig')
} finally {
  if ($certificate) { Remove-Item "Cert:\CurrentUser\My\$($certificate.Thumbprint)" -Force }
  Remove-Item $work -Recurse -Force
}
