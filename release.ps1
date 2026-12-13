$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$version = ([regex]::Match((Get-Content desktop/Cargo.toml -Raw), '(?m)^version\s*=\s*"([^"]+)"')).Groups[1].Value
if (!$version -or ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$version")) {
    throw 'Check the release tag and desktop version'
}
$files = [ordered]@{
    'Hatch-Setup-x64.exe' = "target/release/bundle/nsis/Hatch_${version}_x64-setup.exe"
    'hatchdesk.exe' = 'target/release/hatchdesk.exe'
}
New-Item -ItemType Directory -Force target/publish | Out-Null
$lines = foreach ($entry in $files.GetEnumerator()) {
    $hash = (Get-FileHash -LiteralPath $entry.Value -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -ne (Get-Content -LiteralPath ($entry.Value+'.sha256')).Split(' ')[0]) {throw 'Checksum mismatch'}
    Copy-Item -LiteralPath $entry.Value -Destination (Join-Path target/publish $entry.Key)
    "$hash  $($entry.Key)"
}
Set-Content -Encoding ascii -Path target/publish/SHA256SUMS.txt -Value $lines
$portable = 'target/portable'
New-Item -ItemType Directory -Force $portable | Out-Null
Copy-Item -LiteralPath target/release/hatchdesk-desktop.exe -Destination "$portable/Hatch.exe"
$contents = @("$portable/Hatch.exe", "target/publish/hatchdesk.exe", "LICENSE", "README.md", "CHANGELOG.md", "docs/third-party.txt")
$zip = 'Hatch-Portable-x64.zip'
Compress-Archive -LiteralPath $contents -DestinationPath "target/publish/$zip" -Force
$hash = (Get-FileHash -LiteralPath "target/publish/$zip" -Algorithm SHA256).Hash.ToLowerInvariant()
Add-Content -Encoding ascii -Path target/publish/SHA256SUMS.txt -Value "$hash  $zip"

Compress-Archive -Path 'extension/*' -DestinationPath 'target/publish/Hatch-Chromium.zip' -Force
Compress-Archive -Path 'brand/*' -DestinationPath 'target/publish/Hatch-Brand-Kit.zip' -Force
Copy-Item -LiteralPath 'target/Hatch-VSCode.vsix' -Destination 'target/publish/Hatch-VSCode.vsix'
foreach ($asset in 'Hatch-Chromium.zip','Hatch-Brand-Kit.zip','Hatch-VSCode.vsix') {
    $hash = (Get-FileHash -LiteralPath "target/publish/$asset" -Algorithm SHA256).Hash.ToLowerInvariant()
    Add-Content -Encoding ascii -Path target/publish/SHA256SUMS.txt -Value "$hash  $asset"
}
